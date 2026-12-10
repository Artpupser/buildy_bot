import { GuildFeature } from 'discord.js';
import type { APIGuild, Guild } from 'discord.js';
import { inspectionStage, migrationStage } from '../../core/types/apply-progress.js';
import type { Operation } from '../../core/contracts/operation.interface.js';
import { readGuildSnapshot } from '../snapshots/snapshot.service.js';
import { channelTopicLimits, maxChannelTopicLength } from '../resources/channels/channel-types.js';
import { guildImageFields } from '../configuration/schemas/config.schema.js';
import type { Config } from '../configuration/schemas/config.schema.js';
import { inspectCarlBot } from '../resources/features/carl-bot.js';
import { planMigrations } from '../configuration/migrations/guild-migrations.js';
import { applySoundboard, applyStickers } from '../resources/stickers/expressions.resource.js';
import { applyGuildEmojis } from '../resources/emojis/emoji.resource.js';
import type { RenderInlineEmoji } from '../resources/emojis/inline-emoji.js';
import { applyGuildImage, applyGuildSettings } from '../resources/settings/guild-settings.js';
import { communitySettingsSteps } from '../resources/settings/community.js';
import { applyDiscovery } from '../resources/features/discovery.js';
import type { Ledger } from '../state/state.service.js';
import { publishStatic } from '../resources/webhooks/post.resource.js';
import { applyChannels, deleteGuildChannel } from '../resources/channels/channel.resource.js';
import { applyRoleIcons, applyRoleOrder, applyRoles, configuredRoleIcons, configuredRoleOrder } from '../resources/roles/role.resource.js';
import type { ChannelRow } from '../../shared/types/channel-row.js';

import { discoveryPreference, guildImageLabels } from '../../infrastructure/discord/capabilities.js';

function renderChannelTopics(config: Config, renderEmoji: RenderInlineEmoji) {
  const topics = new Map<string, string | null>();
  for (const [key, spec] of Object.entries(config.channels ?? {})) {
    if (spec.topic === undefined) continue;
    const topic = spec.topic === null ? null : renderEmoji(spec.topic);
    const limit = channelTopicLimits[spec.type] ?? maxChannelTopicLength;
    if (topic && topic.length > limit) throw new Error(`Тема канала «${key}» с эмодзи превышает ${limit} символов.`);
    topics.set(key, topic);
  }
  return topics;
}

async function applyGuildLayout(guild: Guild, config: Config, ledger: Ledger, channels: ChannelRow[],
  current: APIGuild, topics: ReturnType<typeof renderChannelTopics>, recreate: boolean) {
  const enablingCommunity = config.guild?.features?.includes('COMMUNITY') && !current.features.includes(GuildFeature.Community);
  const skipped = await applyChannels(guild, config, ledger, channels, topics, recreate, current, enablingCommunity ? 'base' : undefined);
  const updated = await applyGuildSettings(guild, config, ledger, current);
  if (enablingCommunity) skipped.push(...await applyChannels(guild, config, ledger, channels, topics, recreate, updated, 'community'));
  return { updated, skipped };
}

async function removeReplacedChannels(guild: Guild, ledger: Ledger, recreate: boolean) {
  const pending = Object.entries(ledger.data.replacements);
  if (pending.length && !recreate) {
    throw new Error('Для удаления заменённых каналов завершите восстановление с recreate:true.');
  }
  let removed = 0;
  for (const [id, key] of pending) {
    if (await deleteGuildChannel(guild, id, `удаление заменённого канала ${key}`)) removed++;
    ledger.data.channelAliases ??= {};
    ledger.data.channelAliases[id] = key;
    delete ledger.data.replacements[id];
    await ledger.save();
  }
  return removed;
}

export function createGuildReconciliation(guild: Guild, config: Config, ledger: Ledger, recreate: boolean, persist = false) {
  const hasEntries = (entries?: object) => entries !== undefined && Object.keys(entries).length > 0;
  const roles = config.everyone || hasEntries(config.roles);
  const icons = configuredRoleIcons(config);
  const roleOrder = configuredRoleOrder(config);
  const emojis = hasEntries(config.emojis);
  const layout = config.guild || hasEntries(config.channels);
  const posts = config.webhooks || config['static-media'] || config['system-channels'] ||
    Object.values(config.channels ?? {}).some((channel) => channel.static !== undefined);
  const replacements = recreate || hasEntries(ledger.data.replacements);
  const discovery = discoveryPreference(config.guild);
  const labels = {
    carl: 'Carl-bot',
    roles: 'Роли и права доступа', emojis: 'Эмодзи',
    layout: 'Каналы, профиль и настройки сервера',
    posts: 'Посты, вебхуки и медиа', replacements: 'Удаление заменённых каналов', discovery: 'Путешествия',
  };

  let snapshot: Awaited<ReturnType<typeof readGuildSnapshot>>;
  let updated: APIGuild;
  const community = communitySettingsSteps(guild, config, ledger, () => updated);
  let renderEmoji: RenderInlineEmoji;
  let removed = 0;
  const operations: Operation[] = [];
  const append = (id: string, label: string, run: Operation['run'], reporting = true) => {
    const previous = operations.at(-1);
    operations.push({ id, label, run, reporting, dependsOn: previous ? [previous.id] : [] });
  };
  append('inspection', inspectionStage, async () => { snapshot = await readGuildSnapshot(guild); });
  append('migration', migrationStage, async () => {
    const migrations = planMigrations(guild.id, config, ledger, snapshot);
    await ledger.migrate(migrations, persist ? config : undefined);
  });
  if (roles) append('roles', labels.roles, () => applyRoles(guild, config, ledger, snapshot.roles));
  if (roleOrder.size > 1) append('role-order', 'Порядок ролей', () => applyRoleOrder(guild, roleOrder, ledger));
  if (icons.length) append('role-icons', 'Значки ролей', () => applyRoleIcons(guild, icons, ledger, snapshot.roles, snapshot.current.features));
  append('emojis', labels.emojis, async () => { renderEmoji = await applyGuildEmojis(guild, config, ledger); }, emojis);
  append('layout', labels.layout, async () => {
    updated = snapshot.current;
    if (!layout) return;
    const result = await applyGuildLayout(guild, config, ledger, snapshot.channels, snapshot.current, renderChannelTopics(config, renderEmoji), recreate);
    updated = result.updated;
    return result.skipped.length ? result.skipped.join(' ') : undefined;
  }, Boolean(layout));
  const { stickers, soundboard } = config;
  if (stickers && hasEntries(stickers)) append('stickers', 'Стикеры', () => applyStickers(guild, stickers, ledger));
  if (soundboard && hasEntries(soundboard)) append('soundboard', 'Звуковая панель', () => applySoundboard(guild, soundboard, ledger));
  for (const [index, stage] of community.entries()) append(`community-${index}`, stage.label, stage.run);
  if (posts) append('posts', labels.posts, () => publishStatic(guild, config, ledger, renderEmoji, snapshot.channels));
  if (replacements) append('replacements', labels.replacements, async () => {
    removed = await removeReplacedChannels(guild, ledger, recreate);
  });
  if (discovery !== undefined) append('discovery', labels.discovery, async () => {
    const result = await applyDiscovery(guild, config.guild, updated);
    updated = result.current;
    return result.skipped;
  });
  for (const field of guildImageFields) {
    const value = config.guild?.[field];
    if (value === undefined) continue;
    append(`guild-image-${field}`, guildImageLabels[field], async () => {
      const result = await applyGuildImage(guild, field, value, updated);
      updated = result.current;
      return result.skipped;
    });
  }
  if (config['server-hub'] && Object.keys(config['server-hub']).length) {
    append('server-hub', 'Центр сервера', async () => ({
      status: 'manual',
      detail: 'Перенесите черновик в «Центр сервера → Редактировать» в настольном Discord, если сервер участвует в эксперименте.',
    }));
  }
  if (config['carl-bot']) append('carl-bot', labels.carl, () => inspectCarlBot(guild, config, ledger));
  return { operations, result: () => ({ removed }) };
}
