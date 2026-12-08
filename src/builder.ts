import { GuildFeature } from 'discord.js';
import type { APIGuild, Guild } from 'discord.js';
import { ApplyProgress, inputStage, inspectionStage, migrationStage, restoreStage } from './apply-progress.js';
import { channelTopicLimits, maxChannelTopicLength } from './channels.js';
import { configSchema, materializeConfig } from './config.js';
import type { Config } from './config.js';
import { inspectCarlBot } from './carl-bot.js';
import { packConfig } from './config-archive.js';
import type { ExportOptions } from './config-archive.js';
import { parseConfig } from './config-formats.js';
import { planMigrations } from './guild-migrations.js';
import { exportLive } from './export.js';
import { applyExpressions, applyGuildEmojis } from './expressions.js';
import { downloadConfigAttachments } from './files.js';
import type { ConfigAttachments } from './files.js';
import { resetGuild } from './guild-reset.js';
import type { RenderInlineEmoji } from './inline-emoji.js';
import { applyGuildSettings, communitySettingsSteps, enableDiscovery, fetchGuild } from './settings.js';
import { GuildStateStore } from './state.js';
import type { Ledger } from './state.js';
import { publishStatic } from './static.js';
import { applyChannels, applyRoles, deleteGuildChannel, fetchStructure } from './structure.js';
import type { ChannelRow } from './structure.js';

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
  await applyChannels(guild, config, ledger, channels, topics, recreate, current, enablingCommunity ? 'base' : undefined);
  const updated = await applyGuildSettings(guild, config, ledger, current);
  if (enablingCommunity) await applyChannels(guild, config, ledger, channels, topics, recreate, updated, 'community');
  return updated;
}

async function removeReplacedChannels(guild: Guild, ledger: Ledger, recreate: boolean) {
  const pending = Object.entries(ledger.data.replacements);
  if (pending.length && !recreate) {
    throw new Error('Для удаления заменённых каналов завершите восстановление с recreate:true.');
  }
  let removed = 0;
  for (const [id, key] of pending) {
    if (await deleteGuildChannel(guild, id, `удаление заменённого канала ${key}`)) removed++;
    delete ledger.data.replacements[id];
    await ledger.save();
  }
  return removed;
}

export class Builder {
  readonly #store: GuildStateStore;

  constructor(directory: string) {
    this.#store = new GuildStateStore(directory);
  }

  validate(source: string, markdown: ReadonlyMap<string, string>) {
    return materializeConfig(parseConfig(source), markdown);
  }

  async validateAttachments(attachments: ConfigAttachments) {
    return downloadConfigAttachments(attachments);
  }

  async applyAttachments(guild: Guild, attachments: ConfigAttachments, recreate: boolean, progress = new ApplyProgress()) {
    const config = await progress.run(inputStage, () => this.validateAttachments(attachments));
    return this.apply(guild, config, recreate, progress);
  }

  apply(guild: Guild, config: Config, recreate: boolean, progress = new ApplyProgress()) {
    return this.#store.run(guild.id, async (ledger) => {
      if (Object.keys(ledger.data.replacements).length) {
        throw new Error('Восстановите предыдущую операцию через /builder restore recreate:true перед загрузкой новой конфигурации.');
      }
      return this.#reconcile(guild, config, ledger, recreate, progress, true);
    });
  }

  restore(guild: Guild, recreate: boolean, progress = new ApplyProgress()) {
    return this.#store.run(guild.id, async (ledger) => {
      const config = await progress.run(restoreStage, () => {
        if (!ledger.data.desired) throw new Error('Для этого сервера ещё нет сохранённой конфигурации.');
        const parsed = configSchema.safeParse(ledger.data.desired);
        if (!parsed.success) throw new Error('Сохранённый YAML использует старый формат. Загрузите конфигурацию с разрешениями −1, 0 и 1.');
        return materializeConfig(parsed.data, new Map());
      });
      return this.#reconcile(guild, config, ledger, recreate, progress);
    });
  }

  reset(guild: Guild, originChannel: string) {
    return this.#store.run(guild.id, async (ledger) => {
      const result = await resetGuild(guild, originChannel);
      await ledger.clearServerConfig();
      return result;
    });
  }

  export(guild: Guild, media: boolean, options?: ExportOptions) {
    return this.#store.run(guild.id, async (ledger) => packConfig(await exportLive(guild, ledger, media), options));
  }

  exportSaved(guildId: string, options?: ExportOptions) {
    return this.#store.run(guildId, async (ledger) => {
      const config = ledger.data.desired;
      if (!config) throw new Error('Для этого сервера ещё нет сохранённой конфигурации.');
      return packConfig(config, options);
    });
  }

  async #reconcile(guild: Guild, config: Config, ledger: Ledger, recreate: boolean, progress: ApplyProgress, persist = false) {
    const community = communitySettingsSteps(guild, config, ledger);
    const hasEntries = (entries?: object) => entries !== undefined && Object.keys(entries).length > 0;
    const roles = config.everyone || hasEntries(config.roles);
    const emojis = hasEntries(config.emojis);
    const layout = config.guild || hasEntries(config.channels);
    const expressions = hasEntries(config.stickers) || hasEntries(config.soundboard);
    const posts = config.webhooks || config['static-media'] || config['system-channels'] ||
      Object.values(config.channels ?? {}).some((channel) => channel.static !== undefined);
    const replacements = recreate || hasEntries(ledger.data.replacements);
    const discovery = config.guild?.discoverable ?? config.guild?.features?.includes(GuildFeature.Discoverable);
    const labels = {
      carl: 'Carl-bot',
      roles: 'Роли и права доступа', emojis: 'Эмодзи',
      layout: 'Каналы, профиль и настройки сервера', expressions: 'Стикеры и звуковая панель',
      posts: 'Посты, вебхуки и медиа', replacements: 'Удаление заменённых каналов', discovery: 'Путешествия',
    };
    progress.plan([
      inspectionStage, migrationStage, ...(roles ? [labels.roles] : []), ...(emojis ? [labels.emojis] : []),
      ...(layout ? [labels.layout] : []), ...(expressions ? [labels.expressions] : []),
      ...community.map(({ label }) => label), ...(posts ? [labels.posts] : []),
      ...(replacements ? [labels.replacements] : []), ...(discovery ? [labels.discovery] : []), ...(config['carl-bot'] ? [labels.carl] : []),
    ]);
    const [current, snapshot] = await progress.run(inspectionStage, () => Promise.all([fetchGuild(guild), fetchStructure(guild)]));
    await progress.run(migrationStage, async () => {
      const plan = planMigrations(guild.id, config, ledger, snapshot);
      await ledger.migrate(plan, persist ? config : undefined);
    });
    if (roles) await progress.run(labels.roles, () => applyRoles(guild, config, ledger, snapshot.roles, current.features));
    const reconcileEmojis = () => applyGuildEmojis(guild, config, ledger);
    const renderEmoji = await (emojis ? progress.run(labels.emojis, reconcileEmojis) : reconcileEmojis());
    const updated = layout ? await progress.run(labels.layout,
      () => applyGuildLayout(guild, config, ledger, snapshot.channels, current, renderChannelTopics(config, renderEmoji), recreate)) : current;
    if (expressions) await progress.run(labels.expressions, () => applyExpressions(guild, config, ledger));
    for (const { label, run } of community) await progress.run(label, run, (reason) => reason || undefined);
    if (posts) await progress.run(labels.posts, () => publishStatic(guild, config, ledger, renderEmoji));
    const removed = replacements ? await progress.run(labels.replacements, () => removeReplacedChannels(guild, ledger, recreate)) : 0;
    if (discovery) await progress.run(labels.discovery, () => enableDiscovery(guild, config.guild, updated), (reason) => reason);
    if (config['carl-bot']) await progress.run(labels.carl, () => inspectCarlBot(guild, config, ledger), (reason) => reason);
    return { removed };
  }
}
