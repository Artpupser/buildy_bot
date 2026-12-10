import {
  IconAlertTriangle, IconCompass, IconDoorEnter, IconEye, IconFileCode, IconGif,
  IconLayoutDashboard, IconLayoutGrid, IconLayersIntersect, IconMessage2, IconMoodSmile, IconPhoto, IconRobot,
  IconRoute, IconServer, IconServerCog, IconShieldCheck, IconSitemap, IconSticker, IconUsersGroup,
  IconVolume2, IconWebhook, IconWindow, IconWorld,
} from '@tabler/icons-react';
import type { Schema, Sections } from '../../core/types';

const groups: Sections = [
  ['Сервер', [
    ['guild', 'Профиль и настройки', IconServerCog], ['server-hub', 'Центр сервера', IconLayoutDashboard],
    ['widget', 'Публичный виджет', IconWindow],
    ['automod', 'Автомодерация', IconShieldCheck], ['incidents', 'Инциденты', IconAlertTriangle],
  ]],
  ['Каналы и роли', [
    ['channels', 'Каналы и категории', IconSitemap], ['roles', 'Роли', IconUsersGroup],
    ['everyone', 'Роль @everyone', IconWorld],
  ]],
  ['Сообщество', [
    ['welcome-screen', 'Экран приветствия', IconDoorEnter], ['onboarding', 'Адаптация', IconRoute], ['discovery', 'Путешествия', IconCompass],
    ['webhooks', 'Вебхуки', IconWebhook],
  ]],
  ['Контент', [
    ['content-posts', 'Посты', IconMessage2], ['content-tenor', 'GIF из Tenor', IconGif],
    ['static-media', 'Медиатека', IconPhoto], ['emojis', 'Эмодзи', IconMoodSmile],
    ['soundboard', 'Звуковая панель', IconVolume2], ['stickers', 'Стикеры', IconSticker],
  ]],
  ['Виртуализация', [
    ['virtual-roles', 'Виртуальные роли', IconLayersIntersect], ['system-channels', 'Виртуальные системные каналы', IconServer],
  ]],
  ['Предпросмотр', [['server-preview', 'Полный предпросмотр', IconEye]]],
  ['Интеграция ботов', [['carl-bot', 'Carl-bot', IconRobot]]],
  ['Файл', [['version', 'Версия формата', IconFileCode]]],
];

export function listSections(properties: Record<string, Schema>): Sections {
  const sections = groups.flatMap(([, entries]) => entries);
  const known = new Set(sections.map(([id]) => id));
  const extra = Object.keys(properties).filter((key) => !known.has(key) && !['migrations', 'origin'].includes(key));
  return extra.length ? [...groups, ['Другие настройки', extra.map((key) => [key, key, IconLayoutGrid])]] : groups;
}

export const labels: Record<string, string> = {
  id: 'Discord ID',
  name: 'Название', type: 'Тип', description: 'Описание', position: 'Позиция', color: 'Цвет',
  template: 'Виртуальная роль', permissions: 'Права', allow: 'Разрешить', deny: 'Запретить',
  hoist: 'Отдельная группа участников', mentionable: 'Можно упоминать', parent: 'Родительская категория',
  topic: 'Тема', nsfw: 'Канал 18+', slowmode: 'Медленный режим', bitrate: 'Битрейт',
  moderated: 'Только модераторы',
  'auto-archive': 'Архивирование веток', 'thread-slowmode': 'Медленный режим в новых ветках',
  'voice-region': 'Голосовой регион', 'video-quality': 'Качество камеры', 'post-tags': 'Теги постов',
  'require-post-tag': 'Требовать тег', 'post-reaction': 'Реакция по умолчанию', 'post-sort': 'Сортировка постов', 'post-layout': 'Вид постов',
  widgets: 'Виджеты Центра сервера', notifications: 'Системные сообщения', guide: 'Путеводитель по серверу',
  tasks: 'Первые шаги', resources: 'Страницы ресурсов', action: 'Действие',
  'user-limit': 'Лимит участников', 'on-change': 'При изменении', tag: 'Тег',
  overwrites: 'Права в канале', static: 'Статические посты', webhook: 'Вебхук',
  content: 'Содержимое', markdown: 'Имя файла Markdown', text: 'Текст',
  icon: 'Значок', avatar: 'Аватар', banner: 'Основной баннер', splash: 'Фон приглашения', discovery_splash: 'Фон «Путешествий»',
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
