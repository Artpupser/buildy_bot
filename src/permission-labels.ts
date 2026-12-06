import type { PermissionFlagsBits } from 'discord.js';

const manageExpressions = ['Управлять выражениями сервера', 'Переименовывать и удалять эмодзи, стикеры и звуки звуковой панели сервера.'] as const;

export const permissionLabels = {
  CreateInstantInvite: ['Создавать приглашения', 'Создавать пригласительные ссылки на сервер.'],
  KickMembers: ['Выгонять участников', 'Удалять участников с сервера. Они могут вернуться по приглашению.'],
  BanMembers: ['Блокировать участников', 'Банить и разбанивать участников сервера.'],
  Administrator: ['Администратор', 'Получать все разрешения и обходить ограничения, заданные в каналах.'],
  ManageChannels: ['Управлять каналами', 'Создавать, редактировать и удалять каналы и категории.'],
  ManageGuild: ['Управлять сервером', 'Менять основные настройки сервера и управлять его интеграциями.'],
  AddReactions: ['Добавлять реакции', 'Добавлять к сообщению новые реакции. Нажатие уже существующей реакции доступно отдельно.'],
  ViewAuditLog: ['Просматривать журнал аудита', 'Открывать журнал административных действий на сервере.'],
  PrioritySpeaker: ['Говорить с приоритетом', 'Приглушать других участников голосового канала при использовании приоритетной кнопки.'],
  Stream: ['Транслировать видео и экран', 'Включать камеру и демонстрацию экрана в голосовых каналах.'],
  ViewChannel: ['Просматривать каналы', 'Видеть канал в списке и открывать его.'],
  SendMessages: ['Отправлять сообщения', 'Публиковать сообщения в канале и создавать публикации в канале-форуме.'],
  SendTTSMessages: ['Отправлять сообщения с озвучкой', 'Отправлять сообщения, которые Discord озвучивает через функцию TTS.'],
  ManageMessages: ['Управлять сообщениями', 'Удалять чужие сообщения и управлять реакциями на них.'],
  EmbedLinks: ['Показывать предпросмотр ссылок', 'Добавлять в сообщения встроенные карточки ссылок.'],
  AttachFiles: ['Прикреплять файлы', 'Загружать файлы и изображения в сообщения.'],
  ReadMessageHistory: ['Читать историю сообщений', 'Просматривать сообщения, отправленные ранее.'],
  MentionEveryone: ['Упоминать всех и любые роли', 'Использовать @everyone и @here, а также упоминать роли с выключенным упоминанием.'],
  UseExternalEmojis: ['Использовать эмодзи других серверов', 'Вставлять пользовательские эмодзи со сторонних серверов.'],
  ViewGuildInsights: ['Просматривать статистику сервера', 'Открывать панель аналитики сообщества.'],
  Connect: ['Подключаться к голосовому каналу', 'Входить в голосовые каналы и на сцены.'],
  Speak: ['Говорить в голосовом канале', 'Передавать звук с микрофона в голосовом канале.'],
  MuteMembers: ['Выключать микрофоны участников', 'Отключать и включать микрофоны других участников на уровне сервера.'],
  DeafenMembers: ['Отключать звук участникам', 'Запрещать другим участникам слышать голосовой канал.'],
  MoveMembers: ['Перемещать участников', 'Переводить участников между голосовыми каналами.'],
  UseVAD: ['Использовать активацию по голосу', 'Включать микрофон при обнаружении голоса без удержания кнопки.'],
  ChangeNickname: ['Менять свой никнейм', 'Изменять собственное отображаемое имя на сервере.'],
  ManageNicknames: ['Управлять никнеймами', 'Менять отображаемые имена других участников сервера.'],
  ManageRoles: ['Управлять ролями', 'Создавать, менять и назначать роли ниже своей высшей роли, а также редактировать права каналов.'],
  ManageWebhooks: ['Управлять вебхуками', 'Создавать, изменять и удалять вебхуки каналов.'],
  ManageEmojisAndStickers: manageExpressions,
  ManageGuildExpressions: manageExpressions,
  UseApplicationCommands: ['Использовать команды приложений', 'Запускать slash-команды и команды из контекстного меню.'],
  RequestToSpeak: ['Просить слово на сцене', 'Отправлять модераторам сцены запрос на выступление.'],
  ManageEvents: ['Управлять событиями', 'Редактировать и отменять запланированные события других участников.'],
  ManageThreads: ['Управлять ветками', 'Изменять, архивировать и удалять ветки, а также просматривать закрытые ветки.'],
  CreatePublicThreads: ['Создавать публичные ветки', 'Создавать ветки, доступные участникам с правом просмотра исходного канала.'],
  CreatePrivateThreads: ['Создавать приватные ветки', 'Создавать ветки, в которые можно приглашать отдельных участников.'],
  UseExternalStickers: ['Использовать стикеры других серверов', 'Отправлять стикеры со сторонних серверов.'],
  SendMessagesInThreads: ['Писать в ветках', 'Отправлять сообщения внутри веток и публикаций форума.'],
  UseEmbeddedActivities: ['Запускать активности', 'Использовать встроенные игры и совместные активности Discord.'],
  ModerateMembers: ['Выдавать тайм-аут', 'Временно ограничивать отправку сообщений, реакции и участие в голосовых каналах.'],
  ViewCreatorMonetizationAnalytics: ['Просматривать аналитику монетизации', 'Открывать статистику подписок и доходов сервера.'],
  UseSoundboard: ['Использовать звуковую панель', 'Воспроизводить звуки звуковой панели в голосовых каналах.'],
  CreateGuildExpressions: ['Создавать выражения сервера', 'Добавлять эмодзи, стикеры и звуки на сервер.'],
  CreateEvents: ['Создавать события', 'Планировать события и управлять созданными вами событиями.'],
  UseExternalSounds: ['Использовать звуки других серверов', 'Воспроизводить звуки звуковых панелей сторонних серверов.'],
  SendVoiceMessages: ['Отправлять голосовые сообщения', 'Записывать и отправлять голосовые сообщения в чате.'],
  SetVoiceChannelStatus: ['Менять статус голосового канала', 'Устанавливать и редактировать текстовый статус голосового канала.'],
  SendPolls: ['Создавать опросы', 'Публиковать сообщения с опросами Discord.'],
  UseExternalApps: ['Показывать ответы внешних приложений', 'Разрешать личным приложениям отправлять ответы, видимые другим участникам канала.'],
  PinMessages: ['Закреплять сообщения', 'Добавлять сообщения в список закреплённых и убирать их оттуда.'],
  BypassSlowmode: ['Обходить медленный режим', 'Отправлять сообщения без ожидания таймера медленного режима канала.'],
} satisfies Record<keyof typeof PermissionFlagsBits, readonly [string, string]>;

type PermissionKey = keyof typeof PermissionFlagsBits;

export const permissionGroups = [
  { id: 'moderation', title: 'Модерация' },
  { id: 'communication', title: 'Общение' },
  { id: 'admin', title: 'Администрирование' },
  { id: 'other', title: 'Прочее' },
] as const;

const categories = {
  moderation: [
    'KickMembers', 'BanMembers', 'ViewAuditLog', 'ManageMessages', 'MuteMembers', 'DeafenMembers',
    'MoveMembers', 'ManageNicknames', 'ManageThreads', 'ModerateMembers', 'PinMessages',
  ],
  communication: [
    'AddReactions', 'PrioritySpeaker', 'Stream', 'ViewChannel', 'SendMessages', 'SendTTSMessages',
    'EmbedLinks', 'AttachFiles', 'ReadMessageHistory', 'MentionEveryone', 'UseExternalEmojis',
    'Connect', 'Speak', 'UseVAD', 'RequestToSpeak', 'CreatePublicThreads', 'CreatePrivateThreads',
    'UseExternalStickers', 'SendMessagesInThreads', 'UseSoundboard', 'UseExternalSounds',
    'SendVoiceMessages', 'SetVoiceChannelStatus', 'SendPolls', 'BypassSlowmode',
  ],
  admin: [
    'Administrator', 'ManageChannels', 'ManageGuild', 'ManageRoles', 'ManageWebhooks', 'ManageEmojisAndStickers',
    'ManageGuildExpressions', 'ManageEvents', 'ViewGuildInsights', 'ViewCreatorMonetizationAnalytics',
  ],
  other: [
    'CreateInstantInvite', 'ChangeNickname', 'UseApplicationCommands', 'UseEmbeddedActivities',
    'CreateGuildExpressions', 'CreateEvents', 'UseExternalApps',
  ],
} satisfies Record<typeof permissionGroups[number]['id'], PermissionKey[]>;

export const groupByPermission = Object.fromEntries(
  Object.entries(categories).flatMap(([group, keys]) => keys.map((key) => [key, group])),
) as Record<PermissionKey, string>;
