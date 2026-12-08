import { Locale } from 'discord.js';
import { z } from 'zod';
import {
  channelKinds, channelTopicLimits, childChannelTypes, maxChannelTopicLength, slowmodeChannelTypes, staticChannelTypes, supportsChannelType,
  voiceChannelTypes, webhookChannelTypes,
} from './channels.js';
import type { ChannelKind } from './channels.js';
import { createRoleResolver } from './role-resolver.js';
import { rewriteServerEmoji } from './inline-emoji.js';
import { tenorGifUrl } from './media-sources.js';
import { permissionsSchema } from './roles.js';
import { imagePlacements } from './post-layout.js';

export const fileLimit = 8 * 1024 * 1024;
const key = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/).refine(
  (value) => !['constructor', 'prototype', '__proto__'].includes(value),
  'Reserved key',
).describe('Стабильный ключ из 1–64 латинских букв, цифр, дефисов или подчёркиваний. Первый символ — буква или цифра.');
const roleRefSchema = key.meta({ 'x-editor-ref': 'roles' });
const name = z.string().trim().min(1).max(100);
const image = z.string().regex(/^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/).describe('Изображение PNG, JPEG, GIF или WebP в формате data:image/...;base64,...');
const templateKey = key.optional().describe('Ключ виртуальной роли. Пропущенные поля берутся из шаблона.').meta({ 'x-editor-ref': 'virtual-roles' });
const policy = z.strictObject({
  template: templateKey,
  permissions: permissionsSchema.optional().describe('Права канала по именам Discord. −1 запрещает, 0 снимает переопределение, 1 разрешает. Пропущенные права берутся из выбранного шаблона.'),
});
const role = z.strictObject({
  name: name.optional().describe('Название роли. Можно унаследовать его из виртуальной роли. При первой загрузке используется для поиска существующей роли.'),
  template: templateKey,
  permissions: permissionsSchema.optional().describe('Права роли по именам Discord. −1 запрещает, 0 отменяет решение из шаблона, 1 разрешает. Discord хранит у серверной роли только маску разрешений.'),
  position: z.number().int().min(1).max(250).optional().describe('Порядок среди ролей с заданной позицией. Чем больше число, тем выше роль. При одинаковых значениях сохраняется текущий порядок Discord. Переставляемые роли должны находиться ниже верхней роли бота.'),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().describe('Цвет роли в формате #RRGGBB. Заключите значение в кавычки YAML.'),
  icon: image.nullable().optional().describe('Значок роли в data URI Base64. Требуется доступ к значкам ролей. null удаляет значок.'),
  hoist: z.boolean().optional().describe('Показывать участников с ролью отдельной группой в списке участников.'),
  mentionable: z.boolean().optional().describe('Разрешать обычным участникам упоминать эту роль.'),
});
export const channelTags = ['rules', 'moderation', 'roles', 'hello'] as const;
type ChannelTag = typeof channelTags[number];
const channelRef = z.union([key, z.enum(channelTags.map((tag) => '@' + tag as `@${ChannelTag}`))]).describe('Ключ из channels или ссылка по тегу @rules, @moderation, @roles или @hello. Значения с @ заключаются в кавычки YAML.').meta({ 'x-editor-ref': 'channels-and-tags' });
const systemChannelTypes = ['text'] as const;
const afkChannelTypes = ['voice'] as const;
const systemFlags = [
  [1, 'Приветствия'], [2, 'Бусты'], [4, 'Подсказки'], [8, 'Ответы на приветствия'],
  [16, 'Покупки подписок на роли'], [32, 'Ответы на уведомления о покупках'],
] as const;
const tenorGif = z.string().max(512).refine((value) => Boolean(tenorGifUrl(value)), 'Укажите прямую HTTPS-ссылку на GIF из CDN Tenor.');
const staticMedia = z.strictObject({
  name: name.describe('Название вложения в медиатеке и предпросмотре.'),
  source: z.union([
    z.strictObject({
      data: z.string().regex(/^data:(?:image\/(?:png|jpeg|gif|webp)|audio\/(?:mpeg|ogg|wav|x-wav));base64,[A-Za-z0-9+/]+={0,2}$/)
        .describe('Файл в data URI Base64. Поддерживаются PNG, JPEG, GIF, WebP, MP3, Ogg и WAV.'),
    }),
    z.strictObject({ tenor: tenorGif.describe('Прямая ссылка на GIF, которую бот загружает в системный канал.') }),
  ]).describe('Источник файла для публикации в медиатеке.'),
});
export const markdownFileName = /^[^/\\\p{Cc}]{1,124}\.md$/iu;
const staticPost = z.strictObject({
  webhook: key.describe('Ключ входящего вебхука из webhooks. Он должен указывать на этот же канал.').meta({ 'x-editor-ref': 'webhooks' }),
  content: z.union([
    z.strictObject({ text: z.string().max(200_000).describe('Текст публикации. Поддерживается Markdown Discord, Unicode, разметка пользовательских эмодзи Discord и {{emoji:ключ}} для ссылки на эмодзи из emojis. До 200 000 символов.').meta({ 'x-editor-inline-emoji': true }) }),
    z.strictObject({ markdown: z.string().regex(markdownFileName).describe('Точное имя вложенного файла .md. Прикрепите его при вызове /builder apply.') }),
  ]).describe('Источник публикации. Укажите текст или Markdown-файл. Пустой текст допустим для публикации с медиа.'),
  media: z.array(key).max(10).optional().describe('Ключи вложений из static-media. Изображения показываются в посте, ссылки на звуки ведут в системный канал.'),
  gifs: z.array(tenorGif).max(10).optional().describe('Прямые GIF-ссылки Tenor для показа без загрузки в медиатеку. Суммарно в посте поддерживается до 10 медиа.'),
  'image-placement': z.enum(imagePlacements).optional().describe('Расположение изображений в публикации. below показывает изображения под текстом. above отправляет изображения отдельным сообщением перед текстом. thumbnail показывает первое изображение рядом с текстом, остальные ниже. По умолчанию below.').meta({
    'x-editor-labels': { below: 'Под текстом', above: 'Перед текстом', thumbnail: 'Миниатюра справа' },
  }),
});
const channel = z.strictObject({
  name: name.describe('Имя канала или категории в Discord. При первой загрузке помогает найти существующий объект.'),
  type: z.enum(channelKinds).describe('Тип канала. announcement, stage, forum и media могут требовать возможности сообщества и доступность функции на сервере.'),
  parent: key.optional().describe('Ключ родительской категории из channels. Пропуск размещает канал вне категории. Для самих категорий поле недоступно.').meta({ 'x-editor-ref': 'categories', 'x-editor-visible-for': childChannelTypes }),
  position: z.number().int().min(0).max(500).optional().describe('Позиция в списке каналов Discord.'),
  topic: z.string().max(maxChannelTopicLength).nullable().optional().describe('Тема канала. Поддерживаются Unicode, коды эмодзи Discord и ссылки {{emoji:ключ}} из emojis. Для text и announcement до 1024 символов, для forum и media до 4096. null очищает тему.').meta({
    'x-editor-visible-for': webhookChannelTypes, 'x-editor-inline-emoji': true, 'x-editor-max-length-by-type': channelTopicLimits,
  }),
  nsfw: z.boolean().optional().describe('Отмечать канал как предназначенный для совершеннолетних.'),
  slowmode: z.number().int().min(0).max(21600).optional().describe('Задержка между сообщениями в секундах. 0 отключает медленный режим. Поле доступно для text, voice, stage, forum и media.').meta({ 'x-editor-visible-for': slowmodeChannelTypes }),
  bitrate: z.number().int().min(8000).max(384000).optional().describe('Битрейт voice или stage в битах за секунду. Discord ограничивает максимальное значение по возможностям сервера.').meta({ 'x-editor-visible-for': voiceChannelTypes }),
  'user-limit': z.number().int().min(0).max(99).optional().describe('Максимум участников в voice или stage. 0 снимает ограничение.').meta({ 'x-editor-visible-for': voiceChannelTypes }),
  'on-change': z.enum(['recreate', 'reconfig']).optional().describe('reconfig обновляет канал на месте и сохраняет историю. recreate заменяет канал при изменении и удаляет старую историю только с recreate:true. Категории поддерживают reconfig.'),
  tag: z.enum(channelTags).optional().describe('Уникальный на сервере тег канала. По тегу можно сослаться на канал через строку вроде @rules.'),
  overwrites: z.record(z.union([key, z.literal('@everyone')]), policy).optional().describe('Права канала по ключам из roles или по ключу @everyone. При указании словаря он задаёт весь набор прав для объявленных ролей.'),
  static: z.record(key, staticPost).optional().describe('Публикации по стабильным ключам для text или announcement. Бот синхронизирует посты через вебхуки и закрывает обычную отправку сообщений. Пустой словарь удаляет отслеживаемые посты.').meta({ 'x-editor-visible-for': staticChannelTypes }),
});

const guild = z.strictObject({
  name: z.string().trim().min(2).max(100).optional().describe('Название сервера, отображаемое в Discord.'),
  description: z.string().max(120).nullable().optional().describe('Описание профиля сервера. null очищает описание.'),
  icon: image.nullable().optional().describe('Значок профиля сервера. null удаляет изображение.'),
  banner: image.nullable().optional().describe('Баннер сервера. Поддержка зависит от возможностей сервера. null удаляет баннер.'),
  splash: image.nullable().optional().describe('Фон приглашения на сервер. Поддержка зависит от возможностей сервера. null удаляет фон.'),
  discovery_splash: image.nullable().optional().describe('Фоновое изображение для Discovery. Поддержка зависит от возможностей сервера. null удаляет изображение.'),
  verification_level: z.number().int().min(0).max(4).optional().describe('Проверка участников. 0 — нет, 1 — подтверждённая почта, 2 — аккаунту больше 5 минут, 3 — на сервере больше 10 минут, 4 — подтверждённый телефон.'),
  default_message_notifications: z.union([z.literal(0), z.literal(1)]).optional().describe('Уведомления по умолчанию. 0 — все сообщения, 1 — только упоминания.'),
  explicit_content_filter: z.number().int().min(0).max(2).optional().describe('Фильтр откровенного контента. 0 — выключен, 1 — для участников без ролей, 2 — для всех участников.'),
  afk_timeout: z.literal([60, 300, 900, 1800, 3600]).optional().describe('Сколько секунд бездействия ждать перед переносом в AFK-канал.'),
  system_channel_flags: z.number().int().min(0).max(63).optional().describe('Битовая маска подавления системных сообщений и кнопок. 1 — приветствия, 2 — бусты, 4 — подсказки, 8 — ответы на приветствия, 16 — покупки Server Shop, 32 — ответы на уведомления о покупках.').meta({ 'x-editor-flags': systemFlags }),
  premium_progress_bar_enabled: z.boolean().optional().describe('Показывать участникам индикатор прогресса бустов.'),
  preferred_locale: z.string().min(2).max(16).optional().describe('Язык сервера, например ru или en-US. Discord проверяет допустимые локали.').meta({ 'x-editor-locales': Object.values(Locale) }),
  discoverable: z.boolean().optional().describe('Публиковать сервер в «Путешествиях». Discord проверяет требования к серверу и право «Администратор». Если Discord отклоняет включение с кодом 40006, Builder применяет остальные настройки и сообщает об этом. Переопределяет только DISCOVERABLE из features.'),
  features: z.array(z.enum(['COMMUNITY', 'DISCOVERABLE', 'INVITES_DISABLED', 'RAID_ALERTS_DISABLED'])).optional().describe('Управляемые функции сервера. COMMUNITY включает сообщество, DISCOVERABLE публикует сервер в Discovery при соблюдении условий, INVITES_DISABLED приостанавливает приглашения, RAID_ALERTS_DISABLED выключает уведомления о рейдах. Указанный список заменяет набор этих флагов.'),
  afk_channel_id: channelRef.nullable().optional().describe('Ссылка на voice-канал для неактивных участников. null отключает AFK-канал.').meta({ 'x-editor-channel-types': afkChannelTypes }),
  system_channel_id: channelRef.nullable().optional().describe('Ссылка на text-канал для системных сообщений. null отключает канал.').meta({ 'x-editor-channel-types': systemChannelTypes }),
  rules_channel_id: channelRef.nullable().optional().describe('Ссылка на text-канал правил сообщества. null убирает привязку, если Discord допускает это для сервера.').meta({ 'x-editor-channel-types': systemChannelTypes }),
  public_updates_channel_id: channelRef.nullable().optional().describe('Ссылка на text-канал обновлений Discord для модераторов. null убирает привязку, если сервер допускает это.').meta({ 'x-editor-channel-types': systemChannelTypes }),
  safety_alerts_channel_id: channelRef.nullable().optional().describe('Ссылка на text-канал предупреждений безопасности. null отключает привязку, если сервер допускает это.').meta({ 'x-editor-channel-types': systemChannelTypes }),
});
export const guildChannelFields = [
  'afk_channel_id', 'system_channel_id', 'rules_channel_id', 'public_updates_channel_id', 'safety_alerts_channel_id',
] as const;
export const guildImageFields = ['icon', 'banner', 'splash', 'discovery_splash'] as const;
export const mutableFeatures = ['COMMUNITY', 'DISCOVERABLE', 'INVITES_DISABLED', 'RAID_ALERTS_DISABLED'] as const;

const onboardingOption = z.strictObject({
  title: z.string().min(1).max(100).describe('Название варианта ответа.'),
  description: z.string().max(100).nullable().optional().describe('Краткое пояснение варианта ответа. null очищает текст.'),
  channels: z.array(channelRef).optional().describe('Каналы, на которые Discord подпишет участника после выбора ответа.'),
  roles: z.array(roleRefSchema).optional().describe('Ключи ролей из roles, назначаемых участнику при выборе ответа.'),
  emoji: z.string().max(100).nullable().optional().describe('Эмодзи варианта. Укажите Unicode или ссылку в формате @emoji:ключ. null убирает эмодзи.').meta({ 'x-editor-ref': 'emojis' }),
});
const onboarding = z.strictObject({
  enabled: z.boolean().describe('Показывать онбординг новым участникам. Discord проверяет наличие доступных участникам каналов при включении.'),
  mode: z.literal([0, 1]).describe('Правила проверки онбординга. 0 учитывает только каналы по умолчанию, 1 также учитывает каналы из вопросов.'),
  'default-channels': z.array(channelRef).describe('Каналы, которые Discord автоматически добавит участнику. При включении Discord требует минимум 7 доступных каналов и возможность писать в 5 из них, с учётом mode.'),
  prompts: z.array(z.strictObject({
    title: z.string().min(1).max(100).describe('Текст вопроса, который увидит участник.'),
    type: z.literal([0, 1]).describe('Вид вопроса. 0 — список вариантов, 1 — выпадающий список.'),
    'single-select': z.boolean().describe('Ограничивать выбор одним вариантом.'),
    required: z.boolean().describe('Требовать ответа, чтобы пройти онбординг.'),
    'in-onboarding': z.boolean().describe('Показывать вопрос при входе. При false вопрос доступен через Каналы и роли.'),
    options: z.array(onboardingOption).min(1).describe('Варианты ответа и связанные каналы или роли.'),
  })).describe('Вопросы для новых участников и для раздела Каналы и роли.'),
});
const welcome = z.strictObject({
  enabled: z.boolean().describe('Показывать экран приветствия при входе на сервер.'),
  description: z.string().max(140).nullable().describe('Вводный текст экрана приветствия. null очищает текст.'),
  channels: z.array(z.strictObject({
    channel: channelRef.describe('Канал, на который ведёт ссылка с экрана приветствия.').meta({ 'x-editor-channel-types': webhookChannelTypes }),
    description: z.string().min(1).max(100).describe('Подпись ссылки на экране приветствия.'),
    emoji: z.string().max(100).nullable().optional().describe('Эмодзи ссылки. Укажите Unicode или @emoji:ключ. null убирает эмодзи.').meta({ 'x-editor-ref': 'emojis' }),
  })).max(5).describe('До пяти рекомендуемых каналов с подписями и эмодзи.'),
});
const automod = z.strictObject({
  name: name.describe('Имя правила в интерфейсе AutoMod.'),
  trigger_type: z.literal([1, 3, 4, 5, 6]).describe('Неизменяемый тип триггера. 1 — ключевые слова, 3 — спам, 4 — словари Discord, 5 — массовые упоминания, 6 — ключевые слова в профиле.'),
  trigger_metadata: z.strictObject({
    keyword_filter: z.array(z.string()).optional().describe('Слова и фразы, которые запускают правило для ключевых слов или профиля. Discord поддерживает шаблоны с *.'),
    regex_patterns: z.array(z.string()).optional().describe('Регулярные выражения Rust для поиска в сообщениях или профиле.'),
    presets: z.array(z.literal([1, 2, 3])).optional().describe('Словари Discord. 1 — ненормативная лексика, 2 — сексуальный контент, 3 — оскорбления.'),
    allow_list: z.array(z.string()).optional().describe('Слова и фразы, которые нужно пропускать при работе триггера.'),
    mention_total_limit: z.number().int().min(1).max(50).optional().describe('Допустимое число уникальных упоминаний пользователей и ролей в одном сообщении.'),
    mention_raid_protection_enabled: z.boolean().optional().describe('Автоматически выявлять рейды с массовыми упоминаниями.'),
  }).optional().describe('Параметры, зависящие от выбранного trigger_type.'),
  enabled: z.boolean().optional().describe('Включает действие правила AutoMod.'),
  actions: z.array(z.discriminatedUnion('type', [
    z.strictObject({
      type: z.literal(1).describe('Блокировать сообщение.'),
      custom_message: z.string().max(150).optional().describe('Объяснение блокировки, которое увидит автор сообщения.'),
    }),
    z.strictObject({
      type: z.literal(2).describe('Отправлять уведомление модераторам.'),
      channel: channelRef.describe('Текстовый канал для уведомлений AutoMod.').meta({ 'x-editor-channel-types': systemChannelTypes }),
    }),
    z.strictObject({
      type: z.literal(3).describe('Временно ограничивать общение участника.'),
      duration_seconds: z.number().int().min(1).max(2419200).describe('Длительность тайм-аута в секундах, максимум 28 дней.'),
    }),
    z.strictObject({ type: z.literal(4).describe('Блокировать взаимодействия участника при срабатывании правила профиля.') }),
  ])).min(1).max(3).describe('От одного до трёх действий, выполняемых при срабатывании правила.'),
  'exempt-channels': z.array(channelRef).max(50).optional().describe('Каналы, которые правило AutoMod пропускает.'),
  'exempt-roles': z.array(roleRefSchema).max(20).optional().describe('Ключи ролей, к которым правило AutoMod не применяется.'),
});
const emoji = z.strictObject({
  name: z.string().regex(/^[a-zA-Z0-9_]{2,32}$/).describe('Имя пользовательского эмодзи из латинских букв, цифр или подчёркиваний.'),
  image: image.optional().describe('Изображение при создании эмодзи. Discord API не заменяет файл у существующего эмодзи.'),
  'preview-id': z.string().regex(/^\d{17,20}$/).optional().describe('ID существующего эмодзи Discord для предпросмотра, когда изображение не вложено. При сборке ссылка в посте разрешается по ключу эмодзи.'),
  roles: z.array(roleRefSchema).optional().describe('Ключи ролей, которым доступен эмодзи. Пустой список снимает ограничение.'),
});
const sticker = z.strictObject({
  name: z.string().min(2).max(30).describe('Имя стикера в Discord.'),
  description: z.string().max(100).nullable().optional().describe('Описание стикера для доступности. null очищает описание.'),
  tags: z.string().min(1).max(200).describe('Слова или эмодзи, по которым Discord предлагает этот стикер.'),
  file: z.string().regex(/^data:(?:image\/(?:png|gif)|application\/json);base64,[A-Za-z0-9+/]+={0,2}$/).optional().describe('Файл для создания стикера в data URI Base64. PNG, APNG, GIF или Lottie JSON до 512 КиБ. Lottie доступен только отдельным серверам. У существующего стикера файл не меняется.'),
});
const sound = z.strictObject({
  name: z.string().min(2).max(32).describe('Имя звука в звуковой панели Discord.'),
  volume: z.number().min(0).max(1).optional().describe('Громкость по шкале от 0 до 1.'),
  emoji: z.string().max(100).nullable().optional().describe('Эмодзи звука. Укажите Unicode или ссылку @emoji:ключ. null убирает эмодзи.').meta({ 'x-editor-ref': 'emojis' }),
  file: z.string().regex(/^data:audio\/(?:mpeg|ogg);base64,[A-Za-z0-9+/]+={0,2}$/).optional().describe('MP3 или Ogg в data URI Base64 для создания звука. Лимиты Discord — 512 КиБ и 5,2 секунды. У существующего звука файл не меняется.'),
});
const migrationId = z.string().regex(/^\d{17,20}$/).describe('Discord ID существующего объекта на целевом сервере. Скопируйте его с включённым режимом разработчика Discord.');
const migrations = z.strictObject({
  channels: z.record(key, migrationId).optional().describe('Ключ нового конфига → Discord ID существующего канала или категории того же типа. Миграция сохраняет сообщения, ссылки и ветки.'),
  roles: z.record(key, migrationId).optional().describe('Ключ нового конфига → Discord ID существующей управляемой Builder роли. Миграция сохраняет участников роли.'),
});
const origin = z.strictObject({
  guild: migrationId,
  channels: z.record(key, migrationId).optional().describe('Discord ID каналов из экспорта сервера.'),
  roles: z.record(key, migrationId).optional().describe('Discord ID ролей из экспорта сервера.'),
});
const carlBot = z.strictObject({
  moderation: z.strictObject({
    role: roleRefSchema.optional().describe('Роль модераторов для настройки в Carl-bot.'),
    'log-channel': channelRef.meta({ 'x-editor-channel-types': systemChannelTypes }).optional().describe('Текстовый канал журнала модерации Carl-bot.'),
  }).optional().describe('Параметры модерации для ручного переноса в Carl-bot.'),
  autoroles: z.array(roleRefSchema).optional().describe('Роли для ручной настройки автовыдачи в панели установленного Carl-bot. Builder разрешает ключи в реальные Discord ID.'),
  welcome: z.strictObject({
    channel: channelRef.meta({ 'x-editor-channel-types': systemChannelTypes }).describe('Канал приветствий для настройки в панели установленного Carl-bot.'),
    message: z.string().trim().min(1).max(2000).describe('Текст приветствия для переноса в панель Carl-bot.'),
  }).optional().describe('Настройки приветствия для ручного переноса в Carl-bot.'),
}).describe('Проверка наличия Carl-bot и подготовка настроек для его официальной панели. При отсутствии бота этап пропускается.');

export const configSchema = z.strictObject({
  version: z.literal(1).describe('Версия формата конфигурации. Поддерживается 1.'),
  guild: guild.optional().describe('Профиль, системные каналы, уведомления, безопасность и функции сервера. Указанные поля применяются к серверу.'),
  'virtual-roles': z.record(key, role).optional().describe('Шаблоны с теми же настройками, что и у серверных ролей. Discord не создаёт их как отдельные роли.'),
  everyone: role.omit({ name: true, position: true, color: true, icon: true, hoist: true, mentionable: true }).optional().describe('Настройка разрешений встроенной роли @everyone через перечисление прав или виртуальную роль.'),
  roles: z.record(key, role).optional().describe('Настраиваемые роли по стабильным ключам. Эти ключи используются в ссылках внутри YAML.'),
  channels: z.record(key, channel).optional().describe('Каналы и категории по стабильным ключам. Сохраняйте ключ при переименовании ранее настроенного канала.'),
  origin: origin.optional().describe('Идентификаторы исходного сервера из живого экспорта. Builder использует их только при применении к тому же серверу.'),
  migrations: migrations.optional().describe('Привязки существующих объектов к ключам нового конфига перед применением. Discord ID относятся к целевому серверу.'),
  'carl-bot': carlBot.optional(),
  'system-channels': z.strictObject({
    'static-media': channelRef.optional().describe('Ключ текстового канала для загрузки файлов статического контента.'),
  }).optional().describe('Назначение каналам внутренних функций бота.'),
  'static-media': z.record(key, staticMedia).optional().describe('Переиспользуемые изображения, GIF и звуки для статических постов.'),
  webhooks: z.record(key, z.strictObject({
    name: z.string().trim().min(1).max(80).describe('Отображаемое имя создаваемого вебхука в Discord.'),
    avatar: image.nullable().optional().describe('Аватар вебхука в data URI Base64. null удаляет аватар.'),
    channel: channelRef.describe('Канал назначения вебхука. Поддерживаются text, announcement, forum и media.').meta({ 'x-editor-channel-types': webhookChannelTypes }),
  })).optional().describe('Входящие вебхуки бота по стабильным ключам. Токены в конфиг не входят.'),
  'welcome-screen': welcome.optional().describe('Приветствие и список ссылок, показываемые при входе на сервер.'),
  onboarding: onboarding.optional().describe('Настройки адаптации, список каналов по умолчанию и вопросы для новых участников.'),
  widget: z.strictObject({
    enabled: z.boolean().describe('Включать публичный виджет сервера Discord.'),
    channel: channelRef.nullable().describe('Канал назначения приглашения из виджета. null оставляет виджет без выбранного канала.'),
  }).optional().describe('Публичный виджет сервера и его приглашение.'),
  incidents: z.strictObject({
    invites_disabled_until: z.iso.datetime({ offset: true }).nullable().optional().describe('Приостановить приглашения до указанного времени ISO 8601. null отменяет блокировку. Discord допускает до 24 часов.'),
    dms_disabled_until: z.iso.datetime({ offset: true }).nullable().optional().describe('Приостановить личные сообщения через сервер до времени ISO 8601. null отменяет блокировку. Discord допускает до 24 часов.'),
  }).optional().describe('Временные меры реагирования на инциденты. Истёкшие меры при восстановлении пропускаются.'),
  automod: z.record(key, automod).optional().describe('Правила автоматической модерации по стабильным ключам.'),
  emojis: z.record(key, emoji).optional().describe('Эмодзи сервера по стабильным ключам. Ключ можно использовать в ссылках вида @emoji:ключ.'),
  stickers: z.record(key, sticker).optional().describe('Стикеры сервера по стабильным ключам.'),
  soundboard: z.record(key, sound).optional().describe('Элементы звуковой панели по стабильным ключам.'),
}).describe('Формат YAML для /builder apply. Обязательное поле — version. Пропущенные разделы сохраняют текущие настройки. Суммарный лимит конфигурации и Markdown-вложений — 8 МБ.');
export type Config = z.infer<typeof configSchema>;
export type ChannelConfig = z.infer<typeof channel>;
export function resolveChannel(ref: string, config: Config): string {
  if (!ref.startsWith('@')) return ref;
  const match = Object.entries(config.channels ?? {}).find(([, value]) => value.tag === ref.slice(1));
  if (!match) throw new Error(`Не найден канал с тегом ${ref}.`);
  return match[0];
}

export function removeLegacyAutoRole(value: unknown): void {
  if (typeof value === 'object' && value !== null) Reflect.deleteProperty(value, 'auto-role');
}

export function validateConfigValue(value: unknown): Config {
  removeLegacyAutoRole(value);
  const result = configSchema.safeParse(value);
  if (!result.success) {
    throw new Error(result.error.issues.slice(0, 8).map((issue) =>
      `${issue.path.join('.') || 'Конфигурация'} — ${issue.message}`).join('\n'));
  }
  return result.data;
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
    const slowmode = supportsChannelType(slowmodeChannelTypes, entry.type);
    const voice = supportsChannelType(voiceChannelTypes, entry.type);
    if ((topicLimit === undefined && entry.topic !== undefined) || (entry.topic?.length ?? 0) > (topicLimit ?? maxChannelTopicLength)
        || (!slowmode && entry.slowmode !== undefined) || (!voice && (entry.bitrate !== undefined || entry['user-limit'] !== undefined))) {
      throw new Error(`Канал «${id}» содержит поля, несовместимые с его типом.`);
    }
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
  const emojiRef = (ref?: string | null) => {
    if (ref?.startsWith('@emoji:') && !Object.hasOwn(config.emojis ?? {}, ref.slice(7))) {
      throw new Error('Не объявлен эмодзи «' + ref.slice(7) + '».');
    }
  };
  if (config.widget?.channel) declaredChannel(config.widget.channel);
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
    for (const [key, id] of Object.entries(config.migrations?.[kind] ?? {})) {
      if (!Object.hasOwn(config[kind] ?? {}, key)) throw new Error(`Миграция ссылается на отсутствующий ключ «${key}» (${kind}).`);
      if (ids.has(id)) throw new Error(`Discord ID «${id}» указан дважды в миграции ${kind}.`);
      ids.add(id);
    }
  }
  const carl = config['carl-bot'];
  if (carl?.moderation?.role) roleRef(carl.moderation.role);
  if (carl?.moderation?.['log-channel']) declaredChannel(carl.moderation['log-channel'], systemChannelTypes);
  for (const role of carl?.autoroles ?? []) roleRef(role);
  if (config['carl-bot']?.welcome) declaredChannel(config['carl-bot'].welcome.channel, systemChannelTypes);
  if (Buffer.byteLength(JSON.stringify(config)) > fileLimit) throw new Error('Проверенная конфигурация превышает 8 МиБ.');
  return config;
}
