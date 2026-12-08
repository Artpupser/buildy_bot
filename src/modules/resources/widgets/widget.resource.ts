import { isDeepStrictEqual } from 'node:util';
import { Routes } from 'discord.js';
import type { APIGuildWidgetSettings, Guild } from 'discord.js';
import { auditReason } from '../../../shared/constants/audit.js';

export function fetchWidget(guild: Guild) {
  return guild.client.rest.get(Routes.guildWidgetSettings(guild.id)) as Promise<APIGuildWidgetSettings>;
}

export async function applyWidget(guild: Guild, desired: APIGuildWidgetSettings) {
  if (!isDeepStrictEqual(desired, await fetchWidget(guild))) {
    await guild.client.rest.patch(Routes.guildWidgetSettings(guild.id), { body: desired, reason: auditReason });
  }
}
