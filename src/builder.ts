import { GuildFeature, RESTJSONErrorCodes, Routes } from 'discord.js';
import type { Guild } from 'discord.js';
import { configSchema, materializeConfig, parseConfig, serializeConfig } from './config.js';
import type { Config } from './config.js';
import { withDiscordPermissions } from './discord-permissions.js';
import { exportLive } from './export.js';
import { applyExpressions, applyGuildEmojis } from './expressions.js';
import { applyCommunitySettings, applyGuildSettings, fetchGuild } from './settings.js';
import { GuildStateStore } from './state.js';
import type { Ledger } from './state.js';
import { missingDiscordObject, publishStatic } from './static.js';
import { applyChannels, applyRoles, auditReason, fetchStructure } from './structure.js';

const expressionPermissionHint = 'Проверьте права «Создавать выражения сервера» и «Управлять выражениями сервера».';

export class Builder {
  readonly #store: GuildStateStore;

  constructor(directory: string) {
    this.#store = new GuildStateStore(directory);
  }

  validate(source: string, markdown: ReadonlyMap<string, string>) {
    return materializeConfig(parseConfig(source), markdown);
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

  export(guild: Guild, saved: boolean, media: boolean) {
    return this.#store.run(guild.id, async (ledger) => {
      const config = saved ? ledger.data.desired : await exportLive(guild, ledger, media);
      if (!config) throw new Error('Для этого сервера ещё нет сохранённой конфигурации.');
      return serializeConfig(config);
    });
  }

  async #reconcile(guild: Guild, config: Config, ledger: Ledger, recreate: boolean) {
    const [current, snapshot] = await Promise.all([fetchGuild(guild), fetchStructure(guild)]);
    await applyRoles(guild, config, ledger, snapshot.roles);
    const renderEmoji = await withDiscordPermissions('настройка эмодзи', expressionPermissionHint,
      () => applyGuildEmojis(guild, config, ledger));
    const topics = new Map(Object.entries(config.channels ?? {}).flatMap(([key, spec]) => {
      if (spec.topic === undefined) return [];
      const topic = spec.topic === null ? null : renderEmoji(spec.topic);
      const limit = spec.type === 'text' || spec.type === 'announcement' ? 1024 : 4096;
      if (topic && topic.length > limit) throw new Error(`Тема канала «${key}» с эмодзи превышает ${limit} символов.`);
      return [[key, topic] as const];
    }));
    const enablingCommunity = config.guild?.features?.includes('COMMUNITY') && !current.features.includes(GuildFeature.Community);
    await applyChannels(guild, config, ledger, snapshot.channels, topics, recreate, current, enablingCommunity ? 'base' : undefined);
    await withDiscordPermissions('настройка сервера', 'Проверьте право бота «Управлять сервером».',
      () => applyGuildSettings(guild, config, ledger, current));
    if (enablingCommunity) await applyChannels(guild, config, ledger, snapshot.channels, topics, recreate, current, 'community');
    await withDiscordPermissions('настройка стикеров и звуковой панели', expressionPermissionHint,
      () => applyExpressions(guild, config, ledger));
    await withDiscordPermissions('настройка сообщества', 'Проверьте право бота «Управлять сервером» и доступ к указанным каналам.',
      () => applyCommunitySettings(guild, config, ledger));
    await withDiscordPermissions('публикация статического контента', 'Проверьте «Управлять вебхуками» в каналах публикации. Для медиатеки боту также нужны просмотр канала, чтение истории, отправка сообщений и прикрепление файлов.',
      () => publishStatic(guild, config, ledger, renderEmoji));
    const pending = Object.keys(ledger.data.replacements);
    if (pending.length && !recreate) {
      throw new Error('Для удаления заменённых каналов завершите восстановление с recreate:true.');
    }
    let removed = 0;
    for (const id of pending) {
      try {
        await withDiscordPermissions(`удаление заменённого канала ${ledger.data.replacements[id]}`,
          'Проверьте право «Управлять каналами» в старом канале и его категории.',
          () => guild.client.rest.delete(Routes.channel(id), { reason: auditReason }));
        removed++;
      } catch (error) {
        if (!missingDiscordObject(error, RESTJSONErrorCodes.UnknownChannel)) throw error;
      }
      delete ledger.data.replacements[id];
      await ledger.save();
    }
    return removed;
  }
}
