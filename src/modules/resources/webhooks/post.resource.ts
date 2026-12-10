import { adaptDiscordImage } from '../../../infrastructure/filesystem/media-optimize.js';
import { createHash } from 'node:crypto';
import { ComponentType, MessageFlags, RESTJSONErrorCodes, Routes, WebhookType } from 'discord.js';
import type { APIMessageTopLevelComponent, Guild, Webhook } from 'discord.js';
import type { Config } from '../../configuration/schemas/config.schema.js';
import { hasDiscordErrorCode, withDiscordPermissions } from '../../../infrastructure/discord/adapters/discord-permissions.js';
import type { RenderInlineEmoji } from '../emojis/inline-emoji.js';
import { splitDiscordMessage } from '../../../shared/utils/message-chunks.js';
import { splitPostMedia } from './post-layout.js';
import type { ImagePlacement } from './post-layout.js';
import type { Ledger } from '../../state/state.service.js';
import type { PostState } from '../../state/state.types.js';
import { auditReason } from '../../../shared/constants/audit.js';
import type { ChannelRow } from '../../../shared/types/channel-row.js';
import { createPostChannelLookup, rewritePostChannels } from '../channels/post-channel-references.js';
import { channelId } from '../channels/channel.resource.js';

import type { PostMedia } from './static-media.js';
import { publishMediaIndex, uploadStaticMedia } from './static-media.js';
import { tenorGifUrl } from '../../../shared/utils/media-sources.js';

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

function comparableComponents(components: readonly APIMessageTopLevelComponent[]) {
  return components.map((component) => {
    switch (component.type) {
      case ComponentType.TextDisplay: return [component.type, component.content];
      case ComponentType.MediaGallery: return [component.type, component.items.map(({ media, description }) =>
        [media.url.startsWith('https://cdn.discordapp.com/') ? media.url.split('?')[0] : media.url, description])];
      default: return [component.type];
    }
  });
}

function mediaComponent(item: PostMedia): APIMessageTopLevelComponent {
  if (item.kind === 'image') {
    return { type: ComponentType.MediaGallery, items: [{ media: { url: item.url }, description: item.name }] };
  }
  const title = item.name.replace(/[\\[\]]/g, '\\$&');
  return { type: ComponentType.TextDisplay, content: `[${title}](<${item.url}>)` };
}

export function postMessages(text: string, media: PostMedia[], placement: ImagePlacement | undefined) {
  const { above, below } = splitPostMedia(media, placement, (item) => item.kind === 'image');
  const parts = text.trim() ? splitDiscordMessage(text) : [''];
  return parts.map((content, index): APIMessageTopLevelComponent[] => [
    ...(index === 0 ? above.map(mediaComponent) : []),
    ...(content ? [{ type: ComponentType.TextDisplay, content } as const] : []),
    ...(index === parts.length - 1 ? below.map(mediaComponent) : []),
  ]);
}

function postChannelRenderer(guildId: string, config: Config, ledger: Ledger, liveChannels: readonly ChannelRow[]) {
  const configured = Object.entries(config.channels ?? {}).map(([key, spec]) =>
    ({ key, name: spec.name, id: ledger.id('channels', key), tag: spec.tag }));
  const live = liveChannels.filter(({ id }) => !ledger.data.replacements[id]);
  const lookup = createPostChannelLookup(configured, live);
  const candidates = new Map<string, string | null>();
  function addAlias(source: string | undefined, target: string | undefined) {
    if (!source || !target) return;
    const previous = candidates.get(source);
    if (previous !== target) candidates.set(source, previous === undefined ? target : null);
  }
  for (const { key, id } of configured) {
    addAlias(config.channels?.[key]?.id, id);
    addAlias(config.origin?.channels?.[key], id);
    addAlias(config.migrations?.channels?.[key], id);
    addAlias(/^channel-(\d{17,20})$/.exec(key)?.[1], id);
  }
  for (const [source, key] of Object.entries({ ...ledger.data.channelAliases, ...ledger.data.replacements })) {
    addAlias(source, ledger.id('channels', key));
  }
  const aliases = new Map([...candidates].filter((entry): entry is [string, string] => entry[1] !== null));
  return (text: string) => rewritePostChannels(text, lookup, aliases, guildId);
}

async function configureWebhook(guild: Guild, ledger: Ledger, spec: NonNullable<Config['webhooks']>[string],
  target: string, bound?: Webhook<WebhookType.Incoming | WebhookType.ChannelFollower>) {
  const source = typeof spec.avatar === 'string' ? createHash('sha256').update(spec.avatar).digest('hex') : undefined;
  const known = bound && ledger.data.webhookAvatars?.[bound.id];
  const avatarChanged = spec.avatar === null ? Boolean(bound?.avatar)
    : source !== undefined && (!bound?.avatar || known?.source !== source || known.discord !== bound.avatar);
  const avatar = !bound || avatarChanged ? await adaptDiscordImage(spec.avatar, 'guild') : undefined;
  const hook = !bound ? await guild.channels.createWebhook({ name: spec.name, channel: target, avatar: avatar ?? undefined, reason: auditReason })
    : bound.name !== spec.name || avatarChanged
      ? await bound.edit({ name: spec.name, avatar, reason: auditReason }) : bound;
  if (source && (!bound || avatarChanged)) {
    ledger.data.webhookAvatars ??= {};
    ledger.data.webhookAvatars[hook.id] = { source, discord: hook.avatar };
    await ledger.save();
  } else if (spec.avatar === null && ledger.data.webhookAvatars?.[hook.id]) {
    delete ledger.data.webhookAvatars[hook.id];
    await ledger.save();
  }
  return hook;
}

async function updateMessage(hook: Webhook, id: string, components: APIMessageTopLevelComponent[]): Promise<boolean> {
  try {
    const current = await hook.fetchMessage(id);
    if (!current.flags.has(MessageFlags.IsComponentsV2)) {
      if (!hook.token) throw new Error('Discord не предоставил токен вебхука.');
      await hook.client.rest.patch(Routes.webhookMessage(hook.id, hook.token, id), {
        auth: false,
        query: new URLSearchParams({ with_components: 'true' }),
        body: { content: null, embeds: null, flags: MessageFlags.IsComponentsV2, components, allowed_mentions: allowedMentions },
      });
    } else if (JSON.stringify(comparableComponents(current.components.map((component) => component.toJSON())))
      !== JSON.stringify(comparableComponents(components))) {
      await hook.editMessage(id, { components, withComponents: true, allowedMentions });
    }
    return true;
  } catch (error) {
    if (hasDiscordErrorCode(error, RESTJSONErrorCodes.UnknownMessage)) return false;
    throw error;
  }
}

export function publishStatic(guild: Guild, config: Config, ledger: Ledger, renderEmoji: RenderInlineEmoji, liveChannels: readonly ChannelRow[]) {
  return withDiscordPermissions('публикация статического контента',
    'Проверьте «Управлять вебхуками» в каналах публикации. Для медиатеки боту также нужны просмотр канала, чтение истории, отправка сообщений и прикрепление файлов.',
    () => publishGuildStatic(guild, config, ledger, renderEmoji, liveChannels));
}

async function publishGuildStatic(guild: Guild, config: Config, ledger: Ledger, renderEmoji: RenderInlineEmoji, liveChannels: readonly ChannelRow[]) {
  const renderChannels = postChannelRenderer(guild.id, config, ledger, liveChannels);
  const rendered = new Map<string, string>();
  for (const [channelKey, spec] of Object.entries(config.channels ?? {})) {
    for (const [postKey, post] of Object.entries(spec.static ?? {})) {
      if (!('text' in post.content)) throw new Error('В статическом контенте осталась ссылка на файл.');
      try {
        rendered.set(`${channelKey}/${postKey}`, renderEmoji(renderChannels(post.content.text)));
      } catch (error) {
        throw new Error(`Пост «${channelKey}/${postKey}»: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
      }
    }
  }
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
        return item ? [item] : [];
      });
      for (const gif of new Set(post.gifs ?? [])) {
        const url = tenorGifUrl(gif);
        if (url) attachments.push({ kind: 'image', name: 'GIF из Tenor', url: url.href });
      }
      const text = rendered.get(key);
      if (text === undefined) throw new Error(`Не подготовлен текст публикации «${key}».`);
      const messages = postMessages(text, attachments, post['image-placement']);
      for (const [index, components] of messages.entries()) {
        const previousId = state.messages[index];
        if (previousId && await updateMessage(hook, previousId, components)) continue;
        if (previousId) {
          await clearPost(hook, state, index);
          state.messages.length = index;
          await ledger.save();
        }
        state.messages[index] = (await hook.send({ components, withComponents: true, allowedMentions, flags: MessageFlags.IsComponentsV2 })).id;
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
