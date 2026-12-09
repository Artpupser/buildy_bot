import type { Guild } from 'discord.js';
import { packConfig } from '../../configuration/config.archive.js';
import { exportResourceIds } from '../../configuration/migrations/resource-id-map.js';
import { fetchStructure } from '../../snapshots/snapshot.repository.js';
import type { ExportOptions } from '../../configuration/config.archive.js';
import type { GuildStateStore } from '../../state/state.service.js';
import { exportLive } from '../../../infrastructure/discord/adapters/export-live.js';

export function exportConfig(store: GuildStateStore, guild: Guild, media: boolean, options?: ExportOptions) {
  return store.run(guild.id, async (ledger) => packConfig(await exportLive(guild, ledger, media), options));
}

export function exportSavedConfig(store: GuildStateStore, guildId: string, options?: ExportOptions) {
  return store.run(guildId, async (ledger) => {
    const config = ledger.data.desired;
    if (!config) throw new Error('Для этого сервера ещё нет сохранённой конфигурации.');
    return packConfig(config, options);
  });
}

export async function exportIdMap(guild: Guild) {
  const { channels, roles } = await fetchStructure(guild);
  const protectedRoles = roles.filter((role) => role.managed || role.id === guild.id).map((role) => role.id);
  return Buffer.from(exportResourceIds(channels, roles, protectedRoles));
}
