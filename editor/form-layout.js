import { button, element } from './form-controls.js';
import { object } from './form-schema.js';

export const staticSections = { 'content-posts': 'posts', 'content-tenor': 'tenor', 'static-media': 'library', 'system-channels': 'system' };
export const customSections = new Set(['server-preview', 'boost-1', 'boost-2', 'boost-3', 'carl-bot', 'discovery', 'migrations']);

export const groups = [
  ['Сервер', [
    ['guild', 'Профиль и настройки', 'server'], ['widget', 'Виджет', 'grid'],
    ['automod', 'Автомодерация', 'shield'], ['incidents', 'Инциденты', 'alert'],
  ]],
  ['Каналы и роли', [
    ['channels', 'Каналы и категории', 'hash'], ['roles', 'Роли', 'users'],
    ['everyone', 'Роль @everyone', 'role'],
  ]],
  ['Сообщество', [
    ['welcome-screen', 'Экран приветствия', 'door'], ['onboarding', 'Онбординг', 'list'],
    ['webhooks', 'Вебхуки', 'link'],
  ]],
  ['Контент', [
    ['content-posts', 'Посты', 'list'], ['content-tenor', 'GIF из Tenor', 'smile'],
    ['static-media', 'Медиатека', 'folder'], ['emojis', 'Эмодзи', 'smile'],
    ['soundboard', 'Звуковая панель', 'sound'], ['stickers', 'Стикеры', 'sticker'],
  ]],
  ['Виртуализация', [
    ['virtual-roles', 'Виртуальные роли', 'layers'], ['system-channels', 'Виртуальные системные каналы', 'server'],
  ]],
  ['Предпросмотр', [['server-preview', 'Полный предпросмотр', 'grid']]],
  ['Буст-функции', [
    ['boost-1', 'Уровень 1', 'layers'], ['boost-2', 'Уровень 2', 'layers'], ['boost-3', 'Уровень 3', 'layers'],
  ]],
  ['Миграция', [['migrations', 'Каналы и роли', 'layers'], ['origin', 'Источник экспорта', 'server']]],
  ['Интеграция ботов', [['carl-bot', 'Carl-bot', 'link']]],
  ['Улучшения', [['discovery', 'Путешествия', 'server']]],
  ['Файл', [['version', 'Версия формата', 'code']]],
];

export function renderSectionNavigation(navigation, sectionSelect, { properties, root, active, navigate }) {
  const sections = groups.flatMap(([, entries]) => entries);
  const extra = Object.keys(properties).filter((key) => !sections.some(([id]) => id === key));
  const menu = extra.length ? [...groups, ['Другие настройки', extra.map((key) => [key, key, 'grid'])]] : groups;
  const scroll = navigation.scrollTop;
  navigation.replaceChildren();
  sectionSelect.replaceChildren();
  for (const [heading, entries] of menu) {
    const group = element('div', 'navigation-group');
    const choices = element('optgroup');
    choices.label = heading;
    group.append(element('h3', '', heading));
    for (const [key, label, glyph] of entries) {
      if (!Object.hasOwn(properties, key) && !Object.hasOwn(staticSections, key) && !customSections.has(key)) continue;
      const item = button(label, () => navigate(key), glyph, 'navigation-item');
      item.dataset.section = key;
      if (object(root[key]) && properties[key]?.additionalProperties) {
        const count = element('span', 'navigation-state', String(Object.keys(root[key]).length));
        count.setAttribute('aria-hidden', 'true');
        item.append(count);
      }
      if (key === active) item.setAttribute('aria-current', 'true');
      group.append(item);
      choices.append(new Option(label, key));
    }
    if (choices.childElementCount) {
      navigation.append(group);
      sectionSelect.append(choices);
    }
  }
  navigation.scrollTop = scroll;
  sectionSelect.value = active;
  return sections.find(([key]) => key === active) ?? [active, active, 'grid'];
}

export const labels = {
  name: 'Название', type: 'Тип', description: 'Описание', position: 'Позиция', color: 'Цвет',
  template: 'Виртуальная роль', permissions: 'Права', allow: 'Разрешить', deny: 'Запретить',
  hoist: 'Отдельная группа участников', mentionable: 'Можно упоминать', parent: 'Родительская категория',
  topic: 'Тема', nsfw: 'Канал 18+', slowmode: 'Медленный режим', bitrate: 'Битрейт',
  'user-limit': 'Лимит участников', 'on-change': 'При изменении', tag: 'Тег',
  overwrites: 'Права в канале', static: 'Статические посты', webhook: 'Вебхук',
  content: 'Содержимое', markdown: 'Имя файла Markdown', text: 'Текст',
  icon: 'Значок', avatar: 'Аватар', banner: 'Баннер', splash: 'Фон приглашения', discovery_splash: 'Фон Discovery',
  verification_level: 'Уровень проверки', default_message_notifications: 'Уведомления по умолчанию',
  explicit_content_filter: 'Фильтр контента', afk_timeout: 'Тайм-аут AFK', system_channel_flags: 'Флаги системных сообщений',
  premium_progress_bar_enabled: 'Показывать прогресс бустов', preferred_locale: 'Язык',
  discoverable: 'Показывать сервер в «Путешествиях»', features: 'Функции сервера', afk_channel_id: 'AFK-канал', system_channel_id: 'Системный канал',
  rules_channel_id: 'Канал правил', public_updates_channel_id: 'Канал обновлений', safety_alerts_channel_id: 'Канал предупреждений',
  role: 'Роль', 'log-channel': 'Канал журнала', moderation: 'Модерация', autoroles: 'Автороли', welcome: 'Автоприветствие', message: 'Текст приветствия',
  enabled: 'Включено', channel: 'Канал', channels: 'Каналы', roles: 'Роли', emoji: 'Эмодзи',
  mode: 'Режим', 'default-channels': 'Каналы по умолчанию', prompts: 'Вопросы', title: 'Заголовок',
  'single-select': 'Один вариант ответа', required: 'Обязательный ответ', 'in-onboarding': 'Показывать при входе',
  options: 'Варианты ответа', trigger_type: 'Тип триггера', trigger_metadata: 'Параметры триггера',
  actions: 'Действия', keyword_filter: 'Ключевые слова', regex_patterns: 'Регулярные выражения',
  presets: 'Словари Discord', allow_list: 'Исключения', mention_total_limit: 'Лимит упоминаний',
  mention_raid_protection_enabled: 'Защита от рейдов', custom_message: 'Текст блокировки',
  duration_seconds: 'Длительность в секундах', 'exempt-channels': 'Каналы-исключения', 'exempt-roles': 'Роли-исключения',
  invites_disabled_until: 'Приглашения отключены до', dms_disabled_until: 'Личные сообщения отключены до',
  image: 'Изображение', 'preview-id': 'ID для предпросмотра', tags: 'Ключевые слова', file: 'Файл', volume: 'Громкость',
};

export const enumLabels = {
  text: 'Текстовый', voice: 'Голосовой', category: 'Категория', announcement: 'Объявления',
  stage: 'Сцена', forum: 'Форум', media: 'Медиаканал', reconfig: 'Обновить', recreate: 'Пересоздать',
  rules: 'Правила', moderation: 'Модерация', roles: 'Роли', hello: 'Приветствие',
};

export const recordNames = {
  channels: ['канал', 'channel'], roles: ['роль', 'role'], 'virtual-roles': ['шаблон', 'template'],
  webhooks: ['вебхук', 'webhook'], automod: ['правило', 'rule'], emojis: ['эмодзи', 'emoji'],
  stickers: ['стикер', 'sticker'], soundboard: ['звук', 'sound'], static: ['пост', 'post'],
  overwrites: ['права роли', 'role'],
};


const numericLabels = {
  verification_level: ['Без проверки', 'Подтверждённая почта', 'Аккаунт старше 5 минут', 'На сервере 10 минут', 'Подтверждённый телефон'],
  default_message_notifications: ['Все сообщения', 'Только упоминания'],
  explicit_content_filter: ['Выключен', 'Участники без ролей', 'Все участники'],
  afk_timeout: { 60: '1 минута', 300: '5 минут', 900: '15 минут', 1800: '30 минут', 3600: '1 час' },
  mode: ['Каналы по умолчанию', 'Каналы и вопросы'],
  trigger_type: { 1: 'Ключевые слова', 3: 'Спам', 4: 'Словари Discord', 5: 'Массовые упоминания', 6: 'Профиль участника' },
  presets: { 1: 'Ненормативная лексика', 2: 'Сексуальный контент', 3: 'Оскорбления' },
};

export function choiceLabel(field, value) {
  return numericLabels[field]?.[value] ?? enumLabels[value] ?? String(value);
}

export const newRecordNames = {
  roles: 'Новая роль', 'virtual-roles': 'Новая виртуальная роль', webhooks: 'Публикации', automod: 'Новое правило', stickers: 'Новый стикер',
  soundboard: 'Новый звук',
};

export const channelTemplates = [
  ['text', 'Текстовый канал', 'general', 'общий'],
  ['category', 'Категория', 'category', 'Новая категория'],
  ['voice', 'Голосовой канал', 'voice', 'Голосовой'],
  ['announcement', 'Канал объявлений', 'announcements', 'объявления'],
  ['stage', 'Сцена', 'stage', 'Сцена'],
  ['forum', 'Форум', 'forum', 'форум'],
  ['media', 'Медиаканал', 'media', 'медиа'],
];
