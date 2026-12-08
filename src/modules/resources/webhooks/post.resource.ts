import { createHash } from 'node:crypto';
import { RESTJSONErrorCodes, WebhookType } from 'discord.js';
import type { APIEmbed, Guild, Webhook } from 'discord.js';
import type { Config } from '../../configuration/schemas/config.schema.js';
import { hasDiscordErrorCode, withDiscordPermissions } from '../../../infrastructure/discord/adapters/discord-permissions.js';
import type { RenderInlineEmoji } from '../emojis/inline-emoji.js';
import { splitDiscordMessage } from '../../../shared/utils/message-chunks.js';
import { splitPostMedia } from './post-layout.js';
import type { ImagePlacement } from './post-layout.js';
import type { Ledger } from '../../state/state.service.js';
import type { PostState } from '../../state/state.types.js';
import { auditReason } from '../../../shared/constants/audit.js';
import { channelId } from '../channels/channel.resource.js';

import { publishMediaIndex, uploadStaticMedia } from './static-media.js';
import { tenorGifUrl } from '../../../shared/utils/media-sources.js';

const mediaFooter = { text: 'Builder · Медиатека' };
const allowedMentions = { parse: [] as never[] };

export function ownedWebhook(guild: Guild, hook: Webhook) {
  return hook.type === WebhookType.Incoming && hook.owner?.id === guild.client.user.id;
}

async function clearPost(hook: Webhook | undefined, post: PostState, retain = 0) {
  if (!hook?.token) return;
  for (const id of post.messages.slice(retain)) {
    try {
      await hook.deleteMessage(id);
    } catch (error) {
      if (!hasDiscordErrorCode(error, RESTJSONErrorCodes.UnknownMessage)
        && !hasDiscordErrorCode(error, RESTJSONErrorCodes.UnknownWebhook)) throw error;
    }
  }
}

function comparableEmbeds(embeds: readonly APIEmbed[]) {
  const stable = (address?: string) => address?.startsWith('https://cdn.discordapp.com/') ? address.split('?')[0] : address;
  return embeds.map(({ title, url, image, thumbnail, description }) =>
    [title, url, stable(image?.url), stable(thumbnail?.url), description]);
}

function postMessages(text: string, media: APIEmbed[], placement: ImagePlacement | undefined) {
  const { above, thumbnail, below } = splitPostMedia(media, placement, (item) => Boolean(item.image));
  const parts = text.trim() ? splitDiscordMessage(text) : [];
  const messages = parts.map((content, index): { content?: string; embeds: APIEmbed[] } => ({
    content,
    embeds: index === parts.length - 1 ? [...below] : [],
  }));
  if (!messages.length && (thumbnail || below.length)) messages.push({ embeds: [...below] });
  const first = messages[0];
  if (thumbnail && first) {
    first.embeds.unshift({
      footer: mediaFooter, thumbnail: thumbnail.image, description: first.content, title: first.content ? undefined : thumbnail.title,
    });
    delete first.content;
  }
  if (above.length) messages.unshift({ embeds: above });
  return messages.length ? messages : [{ embeds: [] }];
}

async function configureWebhook(guild: Guild, ledger: Ledger, spec: NonNullable<Config['webhooks']>[string],
  target: string, bound?: Webhook<WebhookType.Incoming | WebhookType.ChannelFollower>) {
  const source = typeof spec.avatar === 'string' ? createHash('sha256').update(spec.avatar).digest('hex') : undefined;
  const known = bound && ledger.data.webhookAvatars?.[bound.id];
  const avatarChanged = spec.avatar === null ? Boolean(bound?.avatar)
    : source !== undefined && (!bound?.avatar || known?.source !== source || known.discord !== bound.avatar);
  const hook = !bound ? await guild.channels.createWebhook({ name: spec.name, channel: target, avatar: spec.avatar ?? undefined, reason: auditReason })
    : bound.name !== spec.name || avatarChanged
      ? await bound.edit({ name: spec.name, avatar: avatarChanged ? spec.avatar : undefined, reason: auditReason }) : bound;
  if (source && (!bound || avatarChanged)) {
    (ledger.data.webhookAvatars ??= {})[hook.id] = { source, discord: hook.avatar };
    await ledger.save();
  } else if (spec.avatar === null && ledger.data.webhookAvatars?.[hook.id]) {
    delete ledger.data.webhookAvatars[hook.id];
    await ledger.save();
  }
  return hook;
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
    if (hasDiscordErrorCode(error, RESTJSONErrorCodes.UnknownMessage)) return false;
    throw error;
  }
}

export function publishStatic(guild: Guild, config: Config, ledger: Ledger, renderEmoji: RenderInlineEmoji) {
  return withDiscordPermissions('публикация статического контента',
    'Проверьте «Управлять вебхуками» в каналах публикации. Для медиатеки боту также нужны просмотр канала, чтение истории, отправка сообщений и прикрепление файлов.',
    () => publishGuildStatic(guild, config, ledger, renderEmoji));
}

async function publishGuildStatic(guild: Guild, config: Config, ledger: Ledger, renderEmoji: RenderInlineEmoji) {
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
    const hook = await configureWebhook(guild, ledger, spec, target, bound);
    await ledger.bind('webhooks', key, hook.id);
    hooks.set(hook.id, hook);
    configured.set(key, hook);
  }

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
      const messages = postMessages(renderEmoji(post.content.text), attachments, post['image-placement']);
      for (const [index, { content, embeds }] of messages.entries()) {
        const previousId = state.messages[index];
        if (previousId && await updateMessage(hook, previousId, content ?? '', embeds)) continue;
        if (previousId) {
          await clearPost(hook, state, index);
          state.messages.length = index;
          await ledger.save();
        }
        state.messages[index] = (await hook.send({ content, allowedMentions, ...(embeds.length ? { embeds } : {}) })).id;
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
