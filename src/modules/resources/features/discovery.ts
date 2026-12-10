import { GuildFeature, Routes } from 'discord.js';
import type { APIGuild, Guild } from 'discord.js';
import type { Config } from '../../configuration/schemas/config.schema.js';
import { tryDiscordFeature } from '../../../infrastructure/discord/adapters/discord-permissions.js';
import { auditReason } from '../../../shared/constants/audit.js';
import { discoveryPreference, missingDiscordFeature } from '../../../infrastructure/discord/capabilities.js';

export async function applyDiscovery(guild: Guild, desired: Config['guild'], current: APIGuild) {
  const enable = discoveryPreference(desired);
  if (enable === undefined || enable === current.features.includes(GuildFeature.Discoverable)) return { current };
  const skipped = enable ? missingDiscordFeature(current.features, GuildFeature.Community) : undefined;
  if (skipped) return { current, skipped };
  const attempt = await tryDiscordFeature('настройка «Путешествий»', 'Проверьте право бота «Администратор».',
    () => guild.client.rest.patch(Routes.guild(guild.id), {
      body: { features: enable ? [...current.features, GuildFeature.Discoverable] : current.features.filter((feature) => feature !== GuildFeature.Discoverable) }, reason: auditReason,
    }) as Promise<APIGuild>);
  return { current: attempt.result ?? current, skipped: attempt.skipped };
}
