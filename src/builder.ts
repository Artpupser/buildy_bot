import { GuildFeature, RESTJSONErrorCodes, Routes } from 'discord.js';
import type { Guild, GuildMember } from 'discord.js';
import { configSchema, materializeConfig, parseConfig, serializeConfig } from './config.js';
import type { Config } from './config.js';
import { exportLive } from './export.js';
import { applyExpressions, applyGuildEmojis } from './expressions.js';
import { applyCommunitySettings, applyGuildSettings, fetchGuild } from './settings.js';
import { GuildStateStore } from './state.js';
import type { Ledger } from './state.js';
import { missingDiscordObject, publishStatic } from './static.js';
import { applyChannels, applyRoles, auditReason, fetchStructure, lookupId } from './structure.js';

export class Builder {
  readonly #store: GuildStateStore;

  constructor(directory: string, readonly memberIntent: boolean) {
    this.#store = new GuildStateStore(directory);
  }

  validate(source: string, markdown: ReadonlyMap<string, string>) {
    return materializeConfig(parseConfig(source), markdown, this.memberIntent);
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
      return this.#reconcile(guild, materializeConfig(parsed.data, new Map(), this.memberIntent), ledger, recreate);
    });
  }

  export(guild: Guild, saved: boolean, media: boolean) {
    return this.#store.run(guild.id, async (ledger) => {
      const config = saved ? ledger.data.desired : await exportLive(guild, ledger, media);
      if (!config) throw new Error('Для этого сервера ещё нет сохранённой конфигурации.');
      return serializeConfig(config);
    });
  }

  async autoAssign(member: GuildMember) {
    if (member.user.bot || member.pending) return;
    await this.#store.run(member.guild.id, async (ledger) => {
      const id = ledger.data.autoRole;
      if (id && !member.roles.cache.has(id)) await member.roles.add(id, auditReason);
    });
  }

  async #reconcile(guild: Guild, config: Config, ledger: Ledger, recreate: boolean) {
    const [current, snapshot] = await Promise.all([fetchGuild(guild), fetchStructure(guild)]);
    await applyRoles(guild, config, ledger, snapshot.roles);
    const renderEmoji = await applyGuildEmojis(guild, config, ledger);
    const topics = new Map(Object.entries(config.channels ?? {}).flatMap(([key, spec]) => {
      if (spec.topic === undefined) return [];
      const topic = spec.topic === null ? null : renderEmoji(spec.topic);
      const limit = spec.type === 'text' || spec.type === 'announcement' ? 1024 : 4096;
      if (topic && topic.length > limit) throw new Error(`Тема канала «${key}» с эмодзи превышает ${limit} символов.`);
      return [[key, topic] as const];
    }));
    const enablingCommunity = config.guild?.features?.includes('COMMUNITY') && !current.features.includes(GuildFeature.Community);
    await applyChannels(guild, config, ledger, snapshot.channels, topics, recreate, current, enablingCommunity ? 'base' : undefined);
    await applyGuildSettings(guild, config, ledger, current);
    if (enablingCommunity) await applyChannels(guild, config, ledger, snapshot.channels, topics, recreate, current, 'community');
    await applyExpressions(guild, config, ledger);
    await applyCommunitySettings(guild, config, ledger);
    await publishStatic(guild, config, ledger, renderEmoji);
    const pending = Object.keys(ledger.data.replacements);
    if (pending.length && !recreate) {
      throw new Error('Для удаления заменённых каналов завершите восстановление с recreate:true.');
    }
    let removed = 0;
    for (const id of pending) {
      try {
        await guild.client.rest.delete(Routes.channel(id), { reason: auditReason });
        removed++;
      } catch (error) {
        if (!missingDiscordObject(error, RESTJSONErrorCodes.UnknownChannel)) throw error;
      }
      delete ledger.data.replacements[id];
      await ledger.save();
    }
    if (config['auto-role'] !== undefined) {
      ledger.data.autoRole = config['auto-role'] ? lookupId(ledger, 'roles', config['auto-role']) : undefined;
      await ledger.save();
    }
    return removed;
  }
}
