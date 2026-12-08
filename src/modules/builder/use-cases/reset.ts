import type { Guild } from 'discord.js';
import { resetGuild } from '../../../infrastructure/discord/adapters/reset-guild.js';
import type { GuildStateStore } from '../../state/state.service.js';

export function resetConfig(store: GuildStateStore, guild: Guild, originChannel: string) {
  return store.run(guild.id, async (ledger) => {
    const result = await resetGuild(guild, originChannel);
    await ledger.clearServerConfig();
    return result;
  });
}
