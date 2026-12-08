import { Routes } from 'discord.js';
import type { APIGuild, APIRole, Guild } from 'discord.js';
import type { ChannelRow } from '../../shared/types/channel-row.js';

export async function fetchStructure(guild: Guild) {
  const rest = guild.client.rest;
  const [roles, channels] = await Promise.all([
    rest.get(Routes.guildRoles(guild.id)) as Promise<APIRole[]>,
    rest.get(Routes.guildChannels(guild.id)) as Promise<ChannelRow[]>,
  ]);
  return { roles, channels };
}

export function fetchGuild(guild: Guild): Promise<APIGuild> {
  return guild.client.rest.get(Routes.guild(guild.id)) as Promise<APIGuild>;
}
