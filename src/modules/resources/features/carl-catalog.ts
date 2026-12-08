export const carlModules = [
  'config', 'automod', 'moderation', 'logging', 'greetings', 'autoroles', 'reaction-roles', 'ranks',
  'embeds', 'feeds', 'autofeeds', 'twitch', 'youtube', 'starboard', 'suggestions', 'tags', 'triggers',
  'polls', 'reminders', 'giveaways', 'highlights', 'member-dump', 'information', 'fun', 'games', 'misc',
] as const;

export type CarlModule = typeof carlModules[number];

export const carlDocs = {
  config: ['Сервер и доступ к командам', 'config'],
  automod: ['Автомодерация и автопурж', 'automod'],
  moderation: ['Модерация и журнал нарушений', 'moderation'],
  logging: ['Журнал событий', 'logging'],
  greetings: ['Приветствия, прощания и дни рождения', 'greetings'],
  autoroles: ['Автороли, Sticky Roles и задержки', 'roles?id=autoroles'],
  'reaction-roles': ['Роли за реакции', 'roles?id=reaction-roles'],
  ranks: ['Ранги и управление ролями', 'roles?id=role-management'],
  embeds: ['Вложения Embed', 'embeds'],
  feeds: ['Объявления по подписке', 'feeds?id=feed-commands'],
  autofeeds: ['Автоматические объявления', 'feeds?id=autofeeds'],
  twitch: ['Уведомления Twitch', 'notifications?id=twitch'],
  youtube: ['Уведомления YouTube', 'notifications?id=youtube'],
  starboard: ['Starboard', 'starboard'],
  suggestions: ['Предложения участников', 'suggestions'],
  tags: ['Теги и пользовательские команды', 'tagstriggers?id=tags'],
  triggers: ['Триггеры ответов и ролей', 'tagstriggers?id=triggers'],
  polls: ['Опросы', 'utilities?id=polls'],
  reminders: ['Напоминания', 'utilities?id=reminders'],
  giveaways: ['Розыгрыши', 'utilities?id=giveaways'],
  highlights: ['Личные уведомления по словам', 'utilities?id=highlights'],
  'member-dump': ['Списки участников', 'utilities?id=member-dump'],
  information: ['Справочные команды', 'utilities?id=information'],
  fun: ['Развлекательные команды', 'fun'],
  games: ['Игры и игровые уведомления', 'games'],
  misc: ['Прочие команды', 'misc'],
} as const satisfies Record<CarlModule, readonly [string, string]>;
