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

type CarlField = { key: string; label: string } & (
  | { type: 'text' }
  | { type: 'boolean' }
  | { type: 'number'; min?: number; max?: number }
  | { type: 'choice'; values: readonly string[] }
);

export const carlFields: Record<CarlModule, readonly CarlField[]> = {
  config: [{ key: 'prefix', label: 'Префикс команд', type: 'text' }, { key: 'command', label: 'Команда для ограничения доступа', type: 'text' }],
  automod: [
    { key: 'rule', label: 'Правило', type: 'choice', values: ['Запрещённые слова', 'Спам', 'Массовые упоминания', 'Приглашения'] },
    { key: 'terms', label: 'Запрещённые слова или ссылки', type: 'text' },
    { key: 'action', label: 'Действие', type: 'choice', values: ['Удалить сообщение', 'Предупредить', 'Выдать мут', 'Исключить', 'Забанить'] },
  ],
  moderation: [
    { key: 'action', label: 'Действие модерации', type: 'choice', values: ['Предупредить', 'Выдать мут', 'Исключить', 'Забанить'] },
    { key: 'reason', label: 'Причина', type: 'text' }, { key: 'duration', label: 'Длительность ограничений', type: 'text' },
  ],
  logging: [{ key: 'event', label: 'Событие для журнала', type: 'choice',
    values: ['Удаление сообщений', 'Изменение сообщений', 'Вход и выход участников', 'Изменение ролей', 'Голосовая активность'] }],
  greetings: [{ key: 'event', label: 'Событие', type: 'choice', values: ['Вход', 'Выход', 'День рождения'] }],
  autoroles: [{ key: 'delay', label: 'Задержка до выдачи роли', type: 'text' }, { key: 'sticky', label: 'Восстанавливать роли при возвращении', type: 'boolean' }],
  'reaction-roles': [{ key: 'message-id', label: 'Discord ID сообщения', type: 'text' }, { key: 'emoji', label: 'Эмодзи для реакции', type: 'text' },
    { key: 'mode', label: 'Режим выдачи', type: 'choice', values: ['Обычный', 'Одна роль', 'Только выдача', 'Только снятие'] }],
  ranks: [{ key: 'action', label: 'Действие с ролью', type: 'choice', values: ['Выдать', 'Снять', 'Разрешить самовыдачу'] }],
  embeds: [{ key: 'message-id', label: 'Discord ID сообщения для редактирования', type: 'text' }],
  feeds: [{ key: 'feed', label: 'Имя ленты', type: 'text' }],
  autofeeds: [{ key: 'interval', label: 'Интервал публикации', type: 'text' }],
  twitch: [{ key: 'streamer', label: 'Имя или ссылка на канал Twitch', type: 'text' }],
  youtube: [{ key: 'creator', label: 'Ссылка или ID канала YouTube', type: 'text' }],
  starboard: [{ key: 'stars', label: 'Минимум звёзд', type: 'number', min: 1 }],
  suggestions: [{ key: 'enabled', label: 'Принимать предложения', type: 'boolean' }],
  tags: [{ key: 'trigger', label: 'Имя тега для вызова', type: 'text' }],
  triggers: [{ key: 'trigger', label: 'Фраза для срабатывания', type: 'text' },
    { key: 'match', label: 'Совпадение текста', type: 'choice', values: ['Всё сообщение', 'Начало сообщения', 'В любой части'] }],
  polls: [{ key: 'question', label: 'Вопрос опроса', type: 'text' }, { key: 'answers', label: 'Варианты ответа через запятую', type: 'text' }],
  reminders: [{ key: 'message', label: 'Текст напоминания', type: 'text' }, { key: 'delay', label: 'Когда напомнить', type: 'text' }],
  giveaways: [{ key: 'prize', label: 'Приз', type: 'text' }, { key: 'duration', label: 'Длительность', type: 'text' }, { key: 'winners', label: 'Число победителей', type: 'number', min: 1 }],
  highlights: [{ key: 'keyword', label: 'Слово для уведомления', type: 'text' }],
  'member-dump': [{ key: 'command', label: 'Команда выгрузки участников', type: 'text' }],
  information: [{ key: 'command', label: 'Справочная команда', type: 'text' }, { key: 'target', label: 'Кого или что показать', type: 'text' }],
  fun: [{ key: 'command', label: 'Развлекательная команда', type: 'text' }, { key: 'argument', label: 'Аргумент команды', type: 'text' }],
  games: [{ key: 'game', label: 'Игра', type: 'text' }, { key: 'command', label: 'Команда или уведомление', type: 'text' }],
  misc: [{ key: 'command', label: 'Команда Carl-bot', type: 'text' }, { key: 'arguments', label: 'Аргументы команды', type: 'text' }],
};
