import type { Guild } from 'discord.js';
import { discordProvider } from '../../infrastructure/discord/discord.provider.js';

export function readGuildSnapshot(guild: Guild) {
  return discordProvider.read(guild);
}
