import type { Config } from './schemas/config.schema.js';
import { afkChannelTypes, channelConfigSchema, guildChannelFields, systemChannelTypes } from './schemas/config.schema.js';
import { fileLimit } from '../../shared/constants/limits.js';
import { channelTopicLimits, maxChannelTopicLength, staticChannelTypes, supportsChannelType, webhookChannelTypes } from '../resources/channels/channel-types.js';
import type { ChannelKind } from '../resources/channels/channel-types.js';
import { createRoleResolver } from '../resources/roles/role-resolver.js';
import { rewriteServerEmoji } from '../resources/emojis/inline-emoji.js';

export function resolveChannel(ref: string, config: Config): string {
  if (!ref.startsWith('@')) return ref;
  const match = Object.entries(config.channels ?? {}).find(([, value]) => value.tag === ref.slice(1));
  if (!match) throw new Error(`Не найден канал с тегом ${ref}.`);
  return match[0];
}

export function removeLegacyAutoRole(value: unknown): void {
  if (typeof value === 'object' && value !== null) Reflect.deleteProperty(value, 'auto-role');
}

export function materializeConfig(config: Config, markdown?: ReadonlyMap<string, string>): Config {
  const roleRef = (ref: string) => {
    if (!Object.hasOwn(config.roles ?? {}, ref)) throw new Error(`Не объявлена роль «${ref}».`);
  };
  const declaredChannel = (ref: string, types?: readonly ChannelKind[]) => {
    const id = resolveChannel(ref, config);
    const channel = Object.hasOwn(config.channels ?? {}, id) ? config.channels?.[id] : undefined;
    if (!channel || (types && !types.includes(channel.type))) throw new Error(`Канал «${ref}» отсутствует или имеет неподходящий тип.`);
    return id;
  };
  const roles = createRoleResolver(config['virtual-roles']);
  for (const ref of Object.keys(config['virtual-roles'] ?? {})) roles.template(ref);
  for (const [id, role] of Object.entries(config.roles ?? {})) {
    if (!roles.merge(role).name) throw new Error(`Укажите название для роли «${id}» или выберите шаблон с названием.`);
  }
  if (config.everyone) roles.merge(config.everyone);
  const library = config['system-channels']?.['static-media'];
  if (library) declaredChannel(library, systemChannelTypes);
  if (!library && Object.keys(config['static-media'] ?? {}).length) {
    throw new Error('Выберите текстовый канал медиатеки в system-channels.static-media.');
  }
  const tags = new Set<string>();
  const checkInlineEmoji = (text: string, context: string) => {
    rewriteServerEmoji(text, (ref) => {
      if (!Object.hasOwn(config.emojis ?? {}, ref)) throw new Error(`Не объявлен эмодзи «${ref}» в ${context}.`);
      return '';
    });
  };
  const emojiRef = (ref?: string | null) => {
    if (ref?.startsWith('@emoji:') && !Object.hasOwn(config.emojis ?? {}, ref.slice(7))) {
      throw new Error('Не объявлен эмодзи «' + ref.slice(7) + '».');
    }
  };
  const channelSpecs = Object.entries(config.channels ?? {});
  for (const [id, entry] of channelSpecs) {
    if (entry.tag && tags.has(entry.tag)) throw new Error(`Тег «${entry.tag}» указан у нескольких каналов.`);
    if (entry.tag) tags.add(entry.tag);
    if (entry.parent) declaredChannel(entry.parent, ['category']);
    if (entry.type === 'category' && (entry.parent || entry['on-change'] === 'recreate')) {
      throw new Error(`Категория «${id}» поддерживает только reconfig и не может иметь родительскую категорию.`);
    }
    const topicLimit = channelTopicLimits[entry.type];
    const ordinaryText = supportsChannelType(staticChannelTypes, entry.type);
    if ((entry.topic?.length ?? 0) > (topicLimit ?? maxChannelTopicLength)) {
      throw new Error(`Тема канала «${id}» превышает допустимую длину.`);
    }
    for (const [field, schema] of Object.entries(channelConfigSchema.shape)) {
      const value = entry[field as keyof typeof entry];
      if (value === undefined) continue;
      const metadata = schema.meta();
      const types = metadata?.['x-editor-visible-for'] as readonly string[] | undefined;
      const max = (metadata?.['x-editor-max-by-type'] as Record<string, number> | undefined)?.[entry.type];
      if ((types && !types.includes(entry.type)) ||
          (max !== undefined && typeof value === 'number' && value > max && field !== 'bitrate')) {
        throw new Error(`Поле «${field}» канала «${id}» несовместимо с его типом ${entry.type}.`);
      }
    }
    const postTags = new Set<string>();
    for (const tag of entry['post-tags'] ?? []) {
      if (tag.id && postTags.has(tag.id)) throw new Error(`ID тега «${tag.id}» указан дважды в канале «${id}».`);
      if (tag.id) postTags.add(tag.id);
      emojiRef(tag.emoji);
    }
    emojiRef(entry['post-reaction']);
    if (entry.topic) checkInlineEmoji(entry.topic, `теме канала «${id}»`);
    for (const [ref, policy] of Object.entries(entry.overwrites ?? {})) {
      if (ref !== '@everyone') roleRef(ref);
      roles.merge(policy);
    }
    if (entry.static && !ordinaryText) throw new Error(`Для статического канала «${id}» требуется тип text или announcement.`);
    for (const post of Object.values(entry.static ?? {})) {
      const webhook = Object.hasOwn(config.webhooks ?? {}, post.webhook) ? config.webhooks?.[post.webhook] : undefined;
      if (!webhook || declaredChannel(webhook.channel) !== id) {
        throw new Error(`Для канала «${id}» нужен вебхук «${post.webhook}» с ссылкой на этот канал.`);
      }
      const media = post.media ?? [];
      const gifs = post.gifs ?? [];
      if (media.length + gifs.length > 10) throw new Error(`В посте канала «${id}» больше 10 медиа.`);
      for (const ref of media) {
        if (!Object.hasOwn(config['static-media'] ?? {}, ref)) throw new Error(`Не объявлено вложение «${ref}».`);
      }
      if ('text' in post.content && !post.content.text.trim() && !media.length && !gifs.length) {
        throw new Error(`Укажите текст или медиа для поста в канале «${id}».`);
      }
      if ('markdown' in post.content && markdown) {
        const value = markdown.get(post.content.markdown);
        if (!value?.trim() || value.length > 200_000) {
          throw new Error(`Прикрепите непустой файл «${post.content.markdown}» длиной до 200 000 символов.`);
        }
        post.content = { text: value };
      }
      if ('text' in post.content) checkInlineEmoji(post.content.text, `посте канала «${id}»`);
    }
  }
  for (const webhook of Object.values(config.webhooks ?? {})) declaredChannel(webhook.channel, webhookChannelTypes);
  for (const field of guildChannelFields) {
    const ref = config.guild?.[field];
    if (ref) declaredChannel(ref, field === 'afk_channel_id' ? afkChannelTypes : systemChannelTypes);
  }
  if (config.widget?.channel) declaredChannel(config.widget.channel);
  const hub = config['server-hub'];
  if (hub?.channel) declaredChannel(hub.channel, staticChannelTypes);
  for (const widget of hub?.widgets ?? []) {
    if (widget.type === 'whiteboard') for (const role of widget.roles ?? []) roleRef(role);
  }
  for (const item of [...(config.onboarding?.guide?.tasks ?? []), ...(config.onboarding?.guide?.resources ?? [])]) {
    declaredChannel(item.channel, staticChannelTypes);
  }
  for (const item of config['welcome-screen']?.channels ?? []) {
    declaredChannel(item.channel, webhookChannelTypes);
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
    for (const action of rule.actions) if (action.type === 2) declaredChannel(action.channel, systemChannelTypes);
  }
  for (const entry of Object.values(config.emojis ?? {})) for (const ref of entry.roles ?? []) roleRef(ref);
  for (const entry of Object.values(config.soundboard ?? {})) emojiRef(entry.emoji);
  for (const kind of ['channels', 'roles'] as const) {
    const ids = new Set<string>();
    for (const key of Object.keys(config.migrations?.[kind] ?? {})) {
      if (!Object.hasOwn(config[kind] ?? {}, key)) throw new Error(`Миграция ссылается на отсутствующий ключ «${key}» (${kind}).`);
    }
    for (const [key, entry] of Object.entries(config[kind] ?? {})) {
      const id = entry.id ?? config.migrations?.[kind]?.[key];
      if (!id) continue;
      if (ids.has(id)) throw new Error(`Discord ID «${id}» указан дважды в миграции ${kind}.`);
      ids.add(id);
    }
  }
  const carl = config['carl-bot'];
  if (carl?.moderation?.role) roleRef(carl.moderation.role);
  if (carl?.moderation?.['log-channel']) declaredChannel(carl.moderation['log-channel'], systemChannelTypes);
  for (const role of carl?.autoroles ?? []) roleRef(role);
  for (const entries of Object.values(carl?.modules ?? {})) {
    for (const entry of entries) {
      if (entry.channel) declaredChannel(entry.channel);
      for (const role of entry.roles ?? []) roleRef(role);
    }
  }
  if (config['carl-bot']?.welcome) declaredChannel(config['carl-bot'].welcome.channel, systemChannelTypes);
  if (Buffer.byteLength(JSON.stringify(config)) > fileLimit) throw new Error('Проверенная конфигурация превышает 8 МиБ.');
  return config;
}
