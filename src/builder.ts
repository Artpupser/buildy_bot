import { GuildFeature } from 'discord.js';
import type { APIGuild, Guild } from 'discord.js';
import { channelTopicLimits, maxChannelTopicLength } from './channels.js';
import { configSchema, materializeConfig, parseConfig, serializeConfig } from './config.js';
import type { Config } from './config.js';
import { exportLive } from './export.js';
import { applyExpressions, applyGuildEmojis } from './expressions.js';
import { downloadConfigAttachments } from './files.js';
import type { ConfigAttachments } from './files.js';
import { resetGuild } from './guild-reset.js';
import type { RenderInlineEmoji } from './inline-emoji.js';
import { applyCommunitySettings, applyGuildSettings, enableDiscovery, fetchGuild } from './settings.js';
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
    const { source, markdown } = await downloadConfigAttachments(attachments);
    return this.validate(source, markdown);
  }

  async applyAttachments(guild: Guild, attachments: ConfigAttachments, recreate: boolean) {
    const config = await this.validateAttachments(attachments);
    return this.apply(guild, config, recreate);
  }

  apply(guild: Guild, config: Config, recreate: boolean) {
    return this.#store.run(guild.id, async (ledger) => {
      if (Object.keys(ledger.data.replacements).length) {
        throw new Error('Восстановите предыдущую операцию через /builder restore recreate:true перед загрузкой нового YAML.');
      }
      ledger.data.desired = config;
      await ledger.save();
      return this.#reconcile(guild, config, ledger, recreate);
    });
  }

  restore(guild: Guild, recreate: boolean) {
    return this.#store.run(guild.id, async (ledger) => {
      const config = ledger.data.desired;
      if (!config) throw new Error('Для этого сервера ещё нет сохранённой конфигурации.');
      const parsed = configSchema.safeParse(config);
      if (!parsed.success) throw new Error('Сохранённый YAML использует старый формат. Загрузите конфигурацию с разрешениями −1, 0 и 1.');
      return this.#reconcile(guild, materializeConfig(parsed.data, new Map()), ledger, recreate);
    });
  }

  reset(guild: Guild, originChannel: string) {
    return this.#store.run(guild.id, async (ledger) => {
      const result = await resetGuild(guild, originChannel);
      await ledger.clearServerConfig();
      return result;
    });
  }

  export(guild: Guild, media: boolean) {
    return this.#store.run(guild.id, async (ledger) => serializeConfig(await exportLive(guild, ledger, media)));
  }

  exportSaved(guildId: string) {
    return this.#store.run(guildId, async (ledger) => {
      const config = ledger.data.desired;
      if (!config) throw new Error('Для этого сервера ещё нет сохранённой конфигурации.');
      return serializeConfig(config);
    });
  }

  async #reconcile(guild: Guild, config: Config, ledger: Ledger, recreate: boolean) {
    const [current, snapshot] = await Promise.all([fetchGuild(guild), fetchStructure(guild)]);
    await applyRoles(guild, config, ledger, snapshot.roles, current.features);
    const renderEmoji = await applyGuildEmojis(guild, config, ledger);
    const updated = await applyGuildLayout(guild, config, ledger, snapshot.channels, current, renderChannelTopics(config, renderEmoji), recreate);
    await applyExpressions(guild, config, ledger);
    await applyCommunitySettings(guild, config, ledger);
    await publishStatic(guild, config, ledger, renderEmoji);
    const removed = await removeReplacedChannels(guild, ledger, recreate);
    const warning = await enableDiscovery(guild, config.guild, updated);
    return { removed, warning };
  }
}
