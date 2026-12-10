import { GuildFeature } from 'discord.js';
import type { APIAutoModerationRule, Guild } from 'discord.js';
import { configSchema, guildChannelFields, guildImageFields, mutableFeatures } from '../../../modules/configuration/schemas/config.schema.js';
import { fileLimit } from '../../../shared/constants/limits.js';
import { resolveChannel } from '../../../modules/configuration/config.normalizer.js';
import type { ChannelConfig, Config } from '../../../modules/configuration/schemas/config.schema.js';
import { fetchEmojis } from '../../../modules/resources/emojis/emoji.resource.js';
import { fetchSounds, fetchStickers } from '../../../modules/resources/stickers/expressions.resource.js';
import { asDataUri } from '../../../shared/utils/data-uri.js';
import { discordDownload } from './cdn.js';
import { discordEmojiCode, rewriteServerEmoji } from '../../../modules/resources/emojis/inline-emoji.js';
import { fetchAutoMod } from '../../../modules/resources/automod/automod.resource.js';
import { fetchOnboarding, fetchWelcome } from '../../../modules/resources/onboarding/onboarding.resource.js';
import { fetchWidget } from '../../../modules/resources/widgets/widget.resource.js';
import { ownedWebhook } from '../../../modules/resources/webhooks/post.resource.js';
import type { Ledger } from '../../../modules/state/state.service.js';
import { supportsChannelType, webhookChannelTypes } from '../../../modules/resources/channels/channel-types.js';
import { permissionsFromMasks } from '../../../modules/resources/permissions/permission-masks.js';
import { fetchGuild, fetchStructure } from '../../../modules/snapshots/snapshot.repository.js';
import { orderedGuildRoles } from '../../../modules/resources/roles/role.resource.js';
import { exportChannelOptions } from '../../../modules/resources/channels/channel-options.js';
import { supportedKind } from '../../../modules/resources/channels/channel.resource.js';

const cdn = 'https://cdn.discordapp.com';

export async function exportLive(guild: Guild, ledger: Ledger, media: boolean): Promise<Config> {
  const [snapshot, live, hooks, emojis, stickers, sounds, widget, rules] = await Promise.all([
    fetchStructure(guild), fetchGuild(guild), guild.fetchWebhooks(), fetchEmojis(guild), fetchStickers(guild),
    fetchSounds(guild), fetchWidget(guild), fetchAutoMod(guild),
  ]);
  let mediaBudget = fileLimit;
  const asset = async (path: string, mime: string | ((buffer: Buffer) => string)) => {
    if (!media) return undefined;
    if (mediaBudget <= 0) throw new Error('Медиа превышают 8 МБ. Используйте export без медиа.');
    const data = await discordDownload(cdn + path, Math.floor(mediaBudget * 3 / 4));
    const uri = asDataUri(typeof mime === 'function' ? mime(data) : mime, data);
    mediaBudget -= uri.length;
    return uri;
  };

  const saved = ledger.data.desired;
  const roles: NonNullable<Config['roles']> = {};
  const channels: NonNullable<Config['channels']> = {};
  const webhooks: NonNullable<Config['webhooks']> = {};
  const roleKeys = new Map<string, string>([[guild.id, '@everyone']]);
  const channelKeys = new Map<string, string>();
  const liveEmojis = new Map(emojis.filter((emoji) => !emoji.managed).map((emoji) => [emoji.id, emoji]));
  const emojiKeys = new Map([...liveEmojis.keys()].map((id) => [id, ledger.key('emojis', id) ?? `emoji-${id}`]));
  const emojiRef = (id?: string | null, name?: string | null) => {
    if (id) {
      const key = emojiKeys.get(id);
      return key ? `@emoji:${key}` : undefined;
    }
    return name ?? undefined;
  };
  const roleColor = (value: number) => '#' + value.toString(16).padStart(6, '0');
  for (const [index, role] of orderedGuildRoles(snapshot.roles, guild.id).entries()) {
    if (role.id === guild.id || role.managed) continue;
    const key = ledger.key('roles', role.id) ?? `role-${role.id}`;
    roleKeys.set(role.id, key);
    roles[key] = { id: role.id, name: role.name, position: index, permissions: permissionsFromMasks(role.permissions),
      color: roleColor(role.colors?.primary_color ?? role.color), hoist: role.hoist, mentionable: role.mentionable,
      icon: role.icon ? await asset(`/role-icons/${role.id}/${role.icon}.png`, 'image/png') : undefined };
  }
  for (const channel of snapshot.channels) {
    if (!supportedKind(channel.type) || ledger.data.replacements[channel.id]) continue;
    channelKeys.set(channel.id, ledger.key('channels', channel.id) ?? `channel-${channel.id}`);
  }
  for (const hook of hooks.values()) {
    const channel = channelKeys.get(hook.channelId);
    if (!channel || !ownedWebhook(guild, hook)) continue;
    const extension = hook.avatar?.startsWith('a_') ? 'gif' : 'png';
    webhooks[ledger.key('webhooks', hook.id) ?? `webhook-${hook.id}`] = {
      name: hook.name, channel, avatar: hook.avatar ? await asset(`/avatars/${hook.id}/${hook.avatar}.${extension}`, `image/${extension}`) : undefined,
    };
  }
  for (const item of snapshot.channels) {
    const type = supportedKind(item.type);
    const key = channelKeys.get(item.id);
    if (!type || !key) continue;
    const previous = saved?.channels?.[key];
    const overwrites: NonNullable<ChannelConfig['overwrites']> = {};
    for (const overwrite of item.permission_overwrites ?? []) {
      const role = roleKeys.get(overwrite.id);
      if (overwrite.type === 0 && role) overwrites[role] = { permissions: permissionsFromMasks(overwrite.allow, overwrite.deny) };
    }
    const staticPosts = previous?.static && Object.fromEntries(Object.entries(previous.static)
      .filter(([, post]) => webhooks[post.webhook]?.channel === key));
    if (previous?.static) {
      for (const [postKey, post] of Object.entries(previous.static)) {
        const hook = saved?.webhooks?.[post.webhook];
        if (!staticPosts || !hook || webhooks[post.webhook]) continue;
        webhooks[post.webhook] = { ...hook, channel: key, avatar: media ? hook.avatar : undefined };
        staticPosts[postKey] = post;
      }
    }
    const liveTopic = item.topic ?? null;
    const savedTopic = previous?.topic;
    const renderedTopic = savedTopic && rewriteServerEmoji(savedTopic, (ref) => {
      const id = ledger.id('emojis', ref);
      const emoji = id && liveEmojis.get(id);
      return emoji ? discordEmojiCode(emoji) : '';
    });
    channels[key] = {
      id: item.id, name: item.name, type, position: item.position, parent: item.parent_id ? channelKeys.get(item.parent_id) : undefined,
      topic: supportsChannelType(webhookChannelTypes, type) ? renderedTopic === liveTopic ? savedTopic : liveTopic : undefined,
      ...exportChannelOptions(item, type, emojiRef), tag: previous?.tag,
      'on-change': previous?.['on-change'], overwrites, static: staticPosts,
    };
  }
  let library: string | undefined;
  const savedLibrary = saved?.['system-channels']?.['static-media'];
  if (saved && savedLibrary) {
    const key = resolveChannel(savedLibrary, saved);
    const previous = saved.channels?.[key];
    if (!channels[key] && previous && !Object.values(channels).some((entry) => entry.tag === previous.tag && previous.tag)) {
      channels[key] = { ...previous, parent: previous.parent && channels[previous.parent] ? previous.parent : undefined };
    }
    if (channels[key]?.type === 'text') library = key;
  }
  const staticMedia = library && saved?.['static-media']
    ? Object.fromEntries(Object.entries(saved['static-media']).filter(([, item]) => media || 'tenor' in item.source))
    : undefined;
  for (const channel of Object.values(channels)) {
    if (!channel.static) continue;
    channel.static = Object.fromEntries(Object.entries(channel.static).flatMap(([key, post]) => {
      const retained = post.media?.filter((ref) => Object.hasOwn(staticMedia ?? {}, ref));
      if (retained) {
        if ('text' in post.content && !post.content.text.trim() && !retained.length && !post.gifs?.length) return [];
        return [[key, { ...post, media: retained }]];
      }
      return [[key, post]];
    }));
  }
  const exportRoles = (ids: Iterable<string>) =>
    Array.from(ids, (id) => roleKeys.get(id)).filter((key): key is string => key !== undefined && key !== '@everyone');
  const exportChannels = (ids: Iterable<string>) =>
    Array.from(ids, (id) => channelKeys.get(id)).filter((key): key is string => key !== undefined);

  const guildConfig: NonNullable<Config['guild']> = {
    name: live.name, description: live.description, verification_level: live.verification_level,
    default_message_notifications: live.default_message_notifications, explicit_content_filter: live.explicit_content_filter,
    afk_timeout: live.afk_timeout, system_channel_flags: live.system_channel_flags & 63,
    premium_progress_bar_enabled: live.premium_progress_bar_enabled, preferred_locale: live.preferred_locale,
    features: mutableFeatures.filter((feature) => (live.features as string[]).includes(feature)),
  };
  for (const field of guildChannelFields) {
    const id = live[field];
    guildConfig[field] = id ? channelKeys.get(id) : null;
  }
  if (media) {
    const paths = { icon: 'icons', banner: 'banners', splash: 'splashes', discovery_splash: 'discovery-splashes' };
    for (const field of guildImageFields) {
      const hash = live[field];
      if (!hash) continue;
      const extension = hash.startsWith('a_') ? 'gif' : 'png';
      guildConfig[field] = await asset(`/${paths[field]}/${guild.id}/${hash}.${extension}`, `image/${extension}`);
    }
  }

  const emojiConfig: NonNullable<Config['emojis']> = {};
  for (const [id, key] of emojiKeys) {
    const emoji = liveEmojis.get(id);
    if (!emoji) continue;
    const animated = emoji.animated ? '?animated=true' : '';
    emojiConfig[key] = {
      name: emoji.name, 'preview-id': emoji.id, roles: exportRoles(emoji.roles ?? []),
      image: await asset(`/emojis/${emoji.id}.webp${animated}`, 'image/webp'),
    };
  }
  const stickerConfig: NonNullable<Config['stickers']> = {};
  for (const sticker of stickers) {
    const key = ledger.key('stickers', sticker.id) ?? `sticker-${sticker.id}`;
    const format = sticker.format_type === 3 ? ['json', 'application/json'] : sticker.format_type === 4 ? ['gif', 'image/gif']
      : ['png', 'image/png'];
    const [ext, mime] = format as [string, string];
    stickerConfig[key] = { name: sticker.name, description: sticker.description, tags: sticker.tags,
      file: await asset(`/stickers/${sticker.id}.${ext}`, mime) };
  }
  const soundConfig: NonNullable<Config['soundboard']> = {};
  for (const sound of sounds) {
    const key = ledger.key('soundboard', sound.sound_id) ?? `sound-${sound.sound_id}`;
    soundConfig[key] = { name: sound.name, volume: sound.volume, emoji: emojiRef(sound.emoji_id, sound.emoji_name),
      file: await asset(`/soundboard-sounds/${sound.sound_id}`, (buffer) => buffer.subarray(0, 4).toString() === 'OggS' ? 'audio/ogg' : 'audio/mpeg') };
  }
  const automod: NonNullable<Config['automod']> = {};
  for (const rule of rules) {
    const actions = rule.actions.flatMap<NonNullable<Config['automod']>[string]['actions'][number]>((action) => {
      switch (action.type) {
        case 1: return [{ type: 1, custom_message: action.metadata?.custom_message ?? undefined }];
        case 2: {
          const id = action.metadata?.channel_id;
          const key = id ? channelKeys.get(id) : undefined;
          return key ? [{ type: 2, channel: key }] : [];
        }
        case 3: return action.metadata?.duration_seconds ? [{ type: 3, duration_seconds: action.metadata.duration_seconds }] : [];
        case 4: return [{ type: 4 }];
        default: return [];
      }
    });
    if (actions.length === 0 || ![1, 3, 4, 5, 6].includes(rule.trigger_type)) continue;
    const key = ledger.key('automod', rule.id) ?? `rule-${rule.id}`;
    const metadata = rule.trigger_metadata as APIAutoModerationRule['trigger_metadata'] & { mention_total_limit?: number };
    automod[key] = {
      name: rule.name, trigger_type: rule.trigger_type as 1 | 3 | 4 | 5 | 6,
      trigger_metadata: {
        ...metadata,
        ...(metadata.mention_total_limit === 0 ? { mention_total_limit: undefined } : {}),
      },
      enabled: rule.enabled, actions, 'exempt-channels': exportChannels(rule.exempt_channels), 'exempt-roles': exportRoles(rule.exempt_roles),
    };
  }

  const everyone = snapshot.roles.find((entry) => entry.id === guild.id);
  const templates = configSchema.shape['virtual-roles'].safeParse(saved?.['virtual-roles']);
  const config: Config = {
    version: 1, guild: guildConfig, 'virtual-roles': templates.success ? templates.data : undefined,
    everyone: everyone ? { permissions: permissionsFromMasks(everyone.permissions) } : undefined,
    roles, channels, webhooks, 'system-channels': library ? { 'static-media': library } : undefined, 'static-media': staticMedia, automod, emojis: emojiConfig, stickers: stickerConfig, soundboard: soundConfig,
    widget: { enabled: widget.enabled, channel: widget.channel_id ? channelKeys.get(widget.channel_id) ?? null : null },
  };
  const draftChannel = (ref?: string) => {
    if (!saved || !ref) return;
    const key = resolveChannel(ref, saved);
    return channels[key] ? key : undefined;
  };
  const hub = saved?.['server-hub'];
  if (hub) config['server-hub'] = {
    ...hub, banner: media ? hub.banner : undefined, channel: draftChannel(hub.channel),
    widgets: hub.widgets?.map((widget) => {
      if (widget.type === 'text-image' && !media) return { ...widget, image: undefined };
      if (widget.type === 'whiteboard') return { ...widget, roles: widget.roles?.filter((key) => Object.hasOwn(roles, key)) };
      return widget;
    }),
  };
  const guide = saved?.onboarding?.guide;
  if (guide) {
    const remap = <T extends { channel: string }>(entries?: T[]) => entries?.flatMap((entry) => {
      const channel = draftChannel(entry.channel);
      return channel ? [{ ...entry, channel }] : [];
    });
    config.onboarding = { guide: { ...guide, tasks: remap(guide.tasks), resources: remap(guide.resources) } };
  }
  const incident = live.incidents_data;
  if (incident) {
    const now = Date.now();
    const active = (until: string | null) => until && Date.parse(until) > now ? until : undefined;
    const invites = active(incident.invites_disabled_until);
    const dms = active(incident.dms_disabled_until);
    if (invites || dms) config.incidents = { invites_disabled_until: invites, dms_disabled_until: dms };
  }
  if (live.features.includes(GuildFeature.Community)) {
    const onboarding = await fetchOnboarding(guild);
    config.onboarding = {
      ...config.onboarding, enabled: onboarding.enabled, mode: onboarding.mode ?? 0, 'default-channels': exportChannels(onboarding.default_channel_ids),
      prompts: onboarding.prompts.map((prompt) => ({
        title: prompt.title, type: prompt.type, 'single-select': prompt.single_select, required: prompt.required,
        'in-onboarding': prompt.in_onboarding, options: prompt.options.map((option) => ({
          title: option.title, description: option.description, channels: exportChannels(option.channel_ids), roles: exportRoles(option.role_ids),
          emoji: emojiRef(option.emoji?.id, option.emoji?.name),
        })),
      })),
    };
    if (live.features.includes(GuildFeature.WelcomeScreenEnabled) || saved?.['welcome-screen']) {
      const welcome = await fetchWelcome(guild);
      config['welcome-screen'] = {
        enabled: live.features.includes(GuildFeature.WelcomeScreenEnabled), description: welcome.description,
        channels: welcome.welcome_channels.flatMap((entry) => {
          const channel = channelKeys.get(entry.channel_id);
          return channel ? [{ channel, description: entry.description, emoji: emojiRef(entry.emoji_id, entry.emoji_name) }] : [];
        }),
      };
    }
  }
  return configSchema.parse(config);
}
