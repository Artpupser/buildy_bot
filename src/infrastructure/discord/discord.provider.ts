import type { Guild } from 'discord.js';
import type { Provider } from '../../core/contracts/provider.interface.js';
import { fetchGuild, fetchStructure } from '../../modules/snapshots/snapshot.repository.js';

type DiscordSnapshot = Awaited<ReturnType<typeof fetchStructure>> & { current: Awaited<ReturnType<typeof fetchGuild>> };

export const discordProvider: Provider<Guild, DiscordSnapshot> = {
  async read(guild) {
    const [current, structure] = await Promise.all([fetchGuild(guild), fetchStructure(guild)]);
    return { current, ...structure };
  },
};
