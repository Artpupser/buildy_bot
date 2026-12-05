import { PermissionFlagsBits } from 'discord.js';
import { parseDocument, stringify } from 'yaml';
import { z } from 'zod';

export const fileLimit = 8 * 1024 * 1024;
const key = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/).refine(
  (value) => !['constructor', 'prototype', '__proto__'].includes(value),
  'Reserved key',
);
const name = z.string().trim().min(1).max(100);
const permissions = z.union([
  z.string().regex(/^\d{1,20}$/).refine((value) => BigInt(value) <= (1n << 64n) - 1n),
  z.array(z.enum(Object.keys(PermissionFlagsBits) as [keyof typeof PermissionFlagsBits])).max(100),
]);
const image = z.string().regex(/^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/);
const policy = z.strictObject({
  template: key.optional(),
  allow: permissions.optional(),
  deny: permissions.optional(),
});
const role = z.strictObject({
  name,
  template: key.optional(),
  permissions: permissions.optional(),
  position: z.number().int().min(1).max(250).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  hoist: z.boolean().optional(),
  mentionable: z.boolean().optional(),
});
export const channelTypes = { text: 0, voice: 2, category: 4, announcement: 5, stage: 13, forum: 15, media: 16 } as const;
export type ChannelKind = keyof typeof channelTypes;
export const channelTags = ['rules', 'moderation', 'roles', 'hello'] as const;
type ChannelTag = typeof channelTags[number];
const channelRef = z.union([key, z.enum(channelTags.map((tag) => '@' + tag as `@${ChannelTag}`))]);
const staticPost = z.strictObject({
  webhook: key,
  content: z.union([
    z.strictObject({ text: z.string().min(1).max(200_000) }),
    z.strictObject({ markdown: z.string().regex(/^[^/\\\u0000-\u001f]{1,124}\.md$/i) }),
  ]),
});
const channel = z.strictObject({
  name,
  type: z.enum(['text', 'voice', 'category', 'announcement', 'stage', 'forum', 'media']),
  parent: key.optional(),
  position: z.number().int().min(0).max(500).optional(),
  topic: z.string().max(4096).nullable().optional(),
  nsfw: z.boolean().optional(),
  slowmode: z.number().int().min(0).max(21600).optional(),
  bitrate: z.number().int().min(8000).max(384000).optional(),
  'user-limit': z.number().int().min(0).max(99).optional(),
  'on-change': z.enum(['recreate', 'reconfig']).optional(),
  tag: z.enum(channelTags).optional(),
  overwrites: z.record(z.union([key, z.literal('@everyone')]), policy).optional(),
  static: z.record(key, staticPost).optional(),
});

const guild = z.strictObject({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().max(120).nullable().optional(),
  icon: image.nullable().optional(),
  banner: image.nullable().optional(),
  splash: image.nullable().optional(),
  discovery_splash: image.nullable().optional(),
  verification_level: z.number().int().min(0).max(4).optional(),
  default_message_notifications: z.union([z.literal(0), z.literal(1)]).optional(),
  explicit_content_filter: z.number().int().min(0).max(2).optional(),
  afk_timeout: z.literal([60, 300, 900, 1800, 3600]).optional(),
  system_channel_flags: z.number().int().min(0).max(63).optional(),
  premium_progress_bar_enabled: z.boolean().optional(),
  preferred_locale: z.string().min(2).max(16).optional(),
  features: z.array(z.enum(['COMMUNITY', 'DISCOVERABLE', 'INVITES_DISABLED', 'RAID_ALERTS_DISABLED'])).optional(),
  afk_channel_id: channelRef.nullable().optional(),
  system_channel_id: channelRef.nullable().optional(),
  rules_channel_id: channelRef.nullable().optional(),
  public_updates_channel_id: channelRef.nullable().optional(),
  safety_alerts_channel_id: channelRef.nullable().optional(),
});
export const guildChannelFields = [
  'afk_channel_id', 'system_channel_id', 'rules_channel_id', 'public_updates_channel_id', 'safety_alerts_channel_id',
] as const;
export const guildImageFields = ['icon', 'banner', 'splash', 'discovery_splash'] as const;
export const mutableFeatures = ['COMMUNITY', 'DISCOVERABLE', 'INVITES_DISABLED', 'RAID_ALERTS_DISABLED'] as const;

const onboardingOption = z.strictObject({
  title: z.string().min(1).max(100),
  description: z.string().max(100).nullable().optional(),
  channels: z.array(channelRef).optional(),
  roles: z.array(key).optional(),
  emoji: z.string().max(100).nullable().optional(),
});
const onboarding = z.strictObject({
  enabled: z.boolean(),
  mode: z.literal([0, 1]),
  'default-channels': z.array(channelRef),
  prompts: z.array(z.strictObject({
    title: z.string().min(1).max(100),
    type: z.literal([0, 1]),
    'single-select': z.boolean(),
    required: z.boolean(),
    'in-onboarding': z.boolean(),
    options: z.array(onboardingOption).min(1),
  })),
});
const welcome = z.strictObject({
  enabled: z.boolean(),
  description: z.string().max(140).nullable(),
  channels: z.array(z.strictObject({
    channel: channelRef,
    description: z.string().min(1).max(100),
    emoji: z.string().max(100).nullable().optional(),
  })).max(5),
});
const automod = z.strictObject({
  name,
  trigger_type: z.literal([1, 3, 4, 5, 6]),
  trigger_metadata: z.strictObject({
    keyword_filter: z.array(z.string()).optional(),
    regex_patterns: z.array(z.string()).optional(),
    presets: z.array(z.literal([1, 2, 3])).optional(),
    allow_list: z.array(z.string()).optional(),
    mention_total_limit: z.number().int().min(1).max(50).optional(),
    mention_raid_protection_enabled: z.boolean().optional(),
  }).optional(),
  enabled: z.boolean().optional(),
  actions: z.array(z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal(1), custom_message: z.string().max(150).optional() }),
    z.strictObject({ type: z.literal(2), channel: channelRef }),
    z.strictObject({ type: z.literal(3), duration_seconds: z.number().int().min(1).max(2419200) }),
    z.strictObject({ type: z.literal(4) }),
  ])).min(1).max(3),
  'exempt-channels': z.array(channelRef).max(50).optional(),
  'exempt-roles': z.array(key).max(20).optional(),
});
const emoji = z.strictObject({
  name: z.string().regex(/^[a-zA-Z0-9_]{2,32}$/),
  image: image.optional(),
  roles: z.array(key).optional(),
});
const sticker = z.strictObject({
  name: z.string().min(2).max(30),
  description: z.string().max(100).nullable().optional(),
  tags: z.string().min(1).max(200),
  file: z.string().regex(/^data:(?:image\/(?:png|gif)|application\/json);base64,[A-Za-z0-9+/]+={0,2}$/).optional(),
});
const sound = z.strictObject({
  name: z.string().min(2).max(32),
  volume: z.number().min(0).max(1).optional(),
  emoji: z.string().max(100).nullable().optional(),
  file: z.string().regex(/^data:audio\/(?:mpeg|ogg);base64,[A-Za-z0-9+/]+={0,2}$/).optional(),
});
export const configSchema = z.strictObject({
  version: z.literal(1),
  guild: guild.optional(),
  'virtual-roles': z.record(key, z.strictObject({
    permissions: permissions.optional(),
    allow: permissions.optional(),
    deny: permissions.optional(),
  })).optional(),
  everyone: role.omit({ name: true, position: true, color: true, hoist: true, mentionable: true }).optional(),
  roles: z.record(key, role).optional(),
  channels: z.record(key, channel).optional(),
  webhooks: z.record(key, z.strictObject({ name: z.string().trim().min(1).max(80), channel: channelRef })).optional(),
  'auto-role': key.nullable().optional(),
  'welcome-screen': welcome.optional(),
  onboarding: onboarding.optional(),
  widget: z.strictObject({ enabled: z.boolean(), channel: channelRef.nullable() }).optional(),
  incidents: z.strictObject({
    invites_disabled_until: z.iso.datetime({ offset: true }).nullable().optional(),
    dms_disabled_until: z.iso.datetime({ offset: true }).nullable().optional(),
  }).optional(),
  automod: z.record(key, automod).optional(),
  emojis: z.record(key, emoji).optional(),
  stickers: z.record(key, sticker).optional(),
  soundboard: z.record(key, sound).optional(),
});
export type Config = z.infer<typeof configSchema>;
export type ChannelConfig = z.infer<typeof channel>;
export type Policy = z.infer<typeof policy>;
export type Permissions = z.infer<typeof permissions>;

export function permissionBits(value?: Permissions): bigint {
  if (typeof value === 'string') return BigInt(value);
  return value?.reduce((bits, flag) => bits | PermissionFlagsBits[flag], 0n) ?? 0n;
}

export function overwriteBits(value: Policy, config: Config) {
  const template = value.template ? config['virtual-roles']?.[value.template] : undefined;
  const allow = permissionBits(value.allow ?? template?.allow ?? template?.permissions);
  const deny = permissionBits(value.deny ?? template?.deny);
  if (allow & deny) throw new Error('В разрешениях канала пересекаются allow и deny.');
  return { allow: allow.toString(), deny: deny.toString() };
}

export function resolveChannel(ref: string, config: Config): string {
  if (!ref.startsWith('@')) return ref;
  const match = Object.entries(config.channels ?? {}).find(([, value]) => value.tag === ref.slice(1));
  if (!match) throw new Error(`Не найден канал с тегом ${ref}.`);
  return match[0];
}

export function parseConfig(source: string): Config {
  const document = parseDocument(source, { version: '1.2', schema: 'core' });
  if (document.errors.length) throw new Error(document.errors[0]?.message);
  const result = configSchema.safeParse(document.toJS({ maxAliasCount: 0 }));
  if (!result.success) {
    throw new Error(result.error.issues.slice(0, 8).map((issue) =>
      `${issue.path.join('.') || 'YAML'} — ${issue.message}`).join('\n'));
  }
  return result.data;
}

export function serializeConfig(config: Config): Buffer {
  const data = Buffer.from(stringify(config, { lineWidth: 0 }));
  if (data.length > fileLimit) throw new Error('Экспорт превышает 8 МБ. Используйте экспорт сохранённой конфигурации или исключите медиа.');
  return data;
}

export function materializeConfig(config: Config, markdown: ReadonlyMap<string, string>, memberIntent: boolean): Config {
  const roleRef = (ref: string) => {
    if (!Object.hasOwn(config.roles ?? {}, ref)) throw new Error(`Не объявлена роль «${ref}».`);
  };
  const declaredChannel = (ref: string, types?: ChannelKind[]) => {
    const id = resolveChannel(ref, config);
    const channel = Object.hasOwn(config.channels ?? {}, id) ? config.channels?.[id] : undefined;
    if (!channel || (types && !types.includes(channel.type))) throw new Error(`Канал «${ref}» отсутствует или имеет неподходящий тип.`);
    return id;
  };
  const templateRef = (ref?: string) => {
    if (ref && !Object.hasOwn(config['virtual-roles'] ?? {}, ref)) throw new Error(`Не объявлена виртуальная роль «${ref}».`);
  };
  const tags = new Set<string>();
  const channelSpecs = Object.entries(config.channels ?? {});
  for (const [id, entry] of channelSpecs) {
    if (entry.tag && tags.has(entry.tag)) throw new Error(`Тег «${entry.tag}» указан у нескольких каналов.`);
    if (entry.tag) tags.add(entry.tag);
    if (entry.parent) declaredChannel(entry.parent, ['category']);
    if (entry.type === 'category' && (entry.parent || entry['on-change'] === 'recreate')) {
      throw new Error(`Категория «${id}» поддерживает только reconfig и не может иметь родительскую категорию.`);
    }
    const textual = ['text', 'announcement', 'forum', 'media'].includes(entry.type);
    const ordinaryText = ['text', 'announcement'].includes(entry.type);
    const slowmode = ['text', 'voice', 'stage', 'forum', 'media'].includes(entry.type);
    const voice = ['voice', 'stage'].includes(entry.type);
    if ((!textual && entry.topic !== undefined) || (ordinaryText && (entry.topic?.length ?? 0) > 1024)
        || (!slowmode && entry.slowmode !== undefined) || (!voice && (entry.bitrate !== undefined || entry['user-limit'] !== undefined))) {
      throw new Error(`Канал «${id}» содержит поля, несовместимые с его типом.`);
    }
    for (const [ref, policy] of Object.entries(entry.overwrites ?? {})) {
      if (ref !== '@everyone') roleRef(ref);
      templateRef(policy.template);
      overwriteBits(policy, config);
    }
    if (entry.static && !ordinaryText) throw new Error(`Для статического канала «${id}» требуется тип text или announcement.`);
    for (const post of Object.values(entry.static ?? {})) {
      const webhook = Object.hasOwn(config.webhooks ?? {}, post.webhook) ? config.webhooks?.[post.webhook] : undefined;
      if (!webhook || declaredChannel(webhook.channel) !== id) {
        throw new Error(`Для канала «${id}» нужен вебхук «${post.webhook}» с ссылкой на этот канал.`);
      }
      if ('markdown' in post.content) {
        const value = markdown.get(post.content.markdown);
        if (!value?.trim() || value.length > 200_000) {
          throw new Error(`Прикрепите непустой файл «${post.content.markdown}» длиной до 200 000 символов.`);
        }
        post.content = { text: value };
      }
    }
  }
  for (const webhook of Object.values(config.webhooks ?? {})) declaredChannel(webhook.channel, ['text', 'announcement', 'forum', 'media']);
  templateRef(config.everyone?.template);
  for (const entry of Object.values(config.roles ?? {})) templateRef(entry.template);
  if (config['auto-role']) {
    roleRef(config['auto-role']);
    if (!memberIntent) throw new Error('Для auto-role включите Server Members Intent в Discord и задайте DISCORD_MEMBER_INTENT=true.');
  }
  for (const field of guildChannelFields) {
    const ref = config.guild?.[field];
    if (ref) declaredChannel(ref, field === 'afk_channel_id' ? ['voice'] : ['text']);
  }
  const emojiRef = (ref?: string | null) => {
    if (ref?.startsWith('@emoji:') && !Object.hasOwn(config.emojis ?? {}, ref.slice(7))) {
      throw new Error('Не объявлен эмодзи «' + ref.slice(7) + '».');
    }
  };
  if (config.widget?.channel) declaredChannel(config.widget.channel);
  for (const item of config['welcome-screen']?.channels ?? []) {
    declaredChannel(item.channel, ['text', 'announcement', 'forum', 'media']);
    emojiRef(item.emoji);
  }
  for (const ref of config.onboarding?.['default-channels'] ?? []) declaredChannel(ref);
  for (const prompt of config.onboarding?.prompts ?? []) {
    for (const option of prompt.options) {
      for (const ref of option.channels ?? []) declaredChannel(ref);
      for (const ref of option.roles ?? []) roleRef(ref);
      emojiRef(option.emoji);
    }
  }
  for (const rule of Object.values(config.automod ?? {})) {
    for (const ref of rule['exempt-channels'] ?? []) declaredChannel(ref);
    for (const ref of rule['exempt-roles'] ?? []) roleRef(ref);
    for (const action of rule.actions) if (action.type === 2) declaredChannel(action.channel, ['text']);
  }
  for (const entry of Object.values(config.emojis ?? {})) for (const ref of entry.roles ?? []) roleRef(ref);
  for (const entry of Object.values(config.soundboard ?? {})) emojiRef(entry.emoji);
  serializeConfig(config);
  return config;
}
