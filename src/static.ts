import { DiscordAPIError, RESTJSONErrorCodes, WebhookType } from 'discord.js';
import type { Guild, Webhook } from 'discord.js';
import type { Config } from './config.js';
import { splitMessage } from './files.js';
import type { Ledger, PostState } from './state.js';
import { auditReason, channelId } from './structure.js';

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

async function updateMessage(hook: Webhook, id: string, content: string): Promise<boolean> {
  try {
    const current = await hook.fetchMessage(id);
    if (current.content !== content) await hook.editMessage(id, { content, allowedMentions });
    return true;
  } catch (error) {
    if (missingDiscordObject(error, RESTJSONErrorCodes.UnknownMessage)) return false;
    throw error;
  }
}

export async function publishStatic(guild: Guild, config: Config, ledger: Ledger) {
  if (!config.webhooks && !Object.values(config.channels ?? {}).some((channel) => channel.static !== undefined)) return;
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
      const messages = splitMessage(post.content.text);
      for (const [index, text] of messages.entries()) {
        const previousId = state.messages[index];
        if (previousId && await updateMessage(hook, previousId, text)) continue;
        if (previousId) {
          // A replacement is appended by Discord. Rebuild the suffix in its original order.
          await clearPost(hook, state, index);
          state.messages.length = index;
          await ledger.save();
        }
        state.messages[index] = (await hook.send({ content: text, allowedMentions })).id;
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
}
