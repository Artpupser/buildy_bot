import { DiscordAPIError, RESTJSONErrorCodes, WebhookType } from 'discord.js';
import type { APIEmbed, Guild, Webhook } from 'discord.js';
import type { Config } from './config.js';
import { fetchEmojis } from './expressions.js';
import { rewriteServerEmoji } from './post-emoji.js';
import { splitDiscordMessage } from './files.js';
import type { Ledger, PostState } from './state.js';
import { auditReason, channelId } from './structure.js';

import { publishMediaIndex, uploadStaticMedia } from './static-media.js';
import { tenorGifUrl } from './media-sources.js';

const mediaFooter = { text: 'Builder · Медиатека' };
const allowedMentions = { parse: [] as never[] };

export function missingDiscordObject(error: unknown, code: RESTJSONErrorCodes) {
  return error instanceof DiscordAPIError && error.code === code;
}

export function ownedWebhook(guild: Guild, hook: Webhook) {
  return hook.type === WebhookType.Incoming && hook.owner?.id === guild.client.user.id;
}

async function clearPost(hook: Webhook | undefined, post: PostState, retain = 0) {
  if (!hook?.token) return;
  for (const id of post.messages.slice(retain)) {
    try {
      await hook.deleteMessage(id);
    } catch (error) {
      if (!missingDiscordObject(error, RESTJSONErrorCodes.UnknownMessage)
        && !missingDiscordObject(error, RESTJSONErrorCodes.UnknownWebhook)) throw error;
    }
  }
}

function comparableEmbeds(embeds: readonly APIEmbed[]) {
  return embeds.map(({ title, url, image }) => {
    const address = image?.url;
    const stable = address?.startsWith('https://cdn.discordapp.com/') ? address.split('?')[0] : address;
    return [title, url, stable];
  });
}

async function updateMessage(hook: Webhook, id: string, content: string, embeds: APIEmbed[]): Promise<boolean> {
  try {
    const current = await hook.fetchMessage(id);
    const media = current.embeds?.filter((embed) => embed.footer?.text === mediaFooter.text) ?? [];
    const changed = JSON.stringify(comparableEmbeds(media.map((embed) => embed.toJSON()))) !== JSON.stringify(comparableEmbeds(embeds));
    if (current.content !== content || changed) {
      await hook.editMessage(id, { content, allowedMentions, ...(media.length || embeds.length ? { embeds } : {}) });
    }
    return true;
  } catch (error) {
    if (missingDiscordObject(error, RESTJSONErrorCodes.UnknownMessage)) return false;
    throw error;
  }
}

export async function publishStatic(guild: Guild, config: Config, ledger: Ledger) {
  const media = await uploadStaticMedia(guild, config, ledger);
  if (!config.webhooks && !Object.values(config.channels ?? {}).some((channel) => channel.static !== undefined)) {
    await publishMediaIndex(guild, config, ledger);
    return;
  }
  const guildHooks = await guild.fetchWebhooks();
  const hooks = guildHooks.filter((hook) => ownedWebhook(guild, hook));
  const configured = new Map<string, Webhook>();
  for (const [key, spec] of Object.entries(config.webhooks ?? {})) {
    const target = channelId(config, ledger, spec.channel);
    const bound = ledger.find('webhooks', key, hooks.filter((hook) => hook.channelId === target).values(),
      (hook) => hook.id, (hook) => hook.name === spec.name);
    const hook = bound ? (bound.name === spec.name ? bound : await bound.edit({ name: spec.name, reason: auditReason }))
      : await guild.channels.createWebhook({ name: spec.name, channel: target, reason: auditReason });
    await ledger.bind('webhooks', key, hook.id);
    hooks.set(hook.id, hook);
    configured.set(key, hook);
  }

  let guildEmojis: Map<string, Awaited<ReturnType<typeof fetchEmojis>>[number]> | undefined;
  for (const [channelKey, spec] of Object.entries(config.channels ?? {})) {
    if (!spec.static) continue;
    const prefix = `${channelKey}/`;
    const retained = new Set<string>();
    for (const [postKey, post] of Object.entries(spec.static)) {
      if (!('text' in post.content)) throw new Error('В статическом контенте осталась ссылка на файл.');
      const key = prefix + postKey;
      retained.add(key);
      const hook = configured.get(post.webhook);
      if (!hook?.token) throw new Error(`Discord не предоставил токен вебхука «${post.webhook}».`);
      const previous = ledger.data.posts[key];
      if (previous && previous.webhook !== hook.id) await clearPost(hooks.get(previous.webhook), previous);
      const state = previous?.webhook === hook.id ? previous : { webhook: hook.id, messages: [] };
      ledger.data.posts[key] = state;
      const attachments = [...new Set(post.media ?? [])].flatMap((key) => {
        const item = media.get(key);
        return item ? [{ ...item, footer: mediaFooter }] : [];
      });
      for (const gif of new Set(post.gifs ?? [])) {
        const url = tenorGifUrl(gif);
        if (url) attachments.push({ image: { url: url.href }, footer: mediaFooter });
      }
      if (!guildEmojis && post.content.text.includes('{{emoji:')) {
        let hasReferences = false;
        rewriteServerEmoji(post.content.text, () => { hasReferences = true; return ''; });
        if (hasReferences) guildEmojis = new Map((await fetchEmojis(guild)).map((emoji) => [emoji.id, emoji]));
      }
      const text = rewriteServerEmoji(post.content.text, (key) => {
        const id = ledger.id('emojis', key);
        const emoji = id ? guildEmojis?.get(id) : undefined;
        if (!emoji || emoji.available === false) {
          throw new Error(`Эмодзи «${key}» недоступен на сервере.`);
        }
        return `<${emoji.animated ? 'a' : ''}:${emoji.name}:${emoji.id}>`;
      });
      const messages = text.trim() ? splitDiscordMessage(text) : [''];
      for (const [index, text] of messages.entries()) {
        const embeds = index === messages.length - 1 ? attachments : [];
        const previousId = state.messages[index];
        if (previousId && await updateMessage(hook, previousId, text, embeds)) continue;
        if (previousId) {
          // A replacement is appended by Discord. Rebuild the suffix in its original order.
          await clearPost(hook, state, index);
          state.messages.length = index;
          await ledger.save();
        }
        state.messages[index] = (await hook.send({ content: text || undefined, allowedMentions, ...(embeds.length ? { embeds } : {}) })).id;
        await ledger.save();
      }
      if (state.messages.length > messages.length) {
        await clearPost(hook, state, messages.length);
        state.messages.length = messages.length;
        await ledger.save();
      }
    }
    for (const [key, tracked] of Object.entries(ledger.data.posts)) {
      if (!key.startsWith(prefix) || retained.has(key)) continue;
      await clearPost(hooks.get(tracked.webhook), tracked);
      delete ledger.data.posts[key];
      await ledger.save();
    }
  }
  await publishMediaIndex(guild, config, ledger);
}
