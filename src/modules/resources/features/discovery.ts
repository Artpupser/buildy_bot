import { GuildFeature, Routes } from 'discord.js';
import type { APIGuild, Guild } from 'discord.js';
import type { Config } from '../../configuration/schemas/config.schema.js';
import { tryDiscordFeature } from '../../../infrastructure/discord/adapters/discord-permissions.js';
import { auditReason } from '../../../shared/constants/audit.js';
import { discoveryPreference, missingDiscordFeature } from '../../../infrastructure/discord/capabilities.js';

export async function enableDiscovery(guild: Guild, desired: Config['guild'], current: APIGuild) {
  if (discoveryPreference(desired) !== true || current.features.includes(GuildFeature.Discoverable)) return { current };
  const skipped = missingDiscordFeature(current.features, GuildFeature.Community);
  if (skipped) return { current, skipped };
  const attempt = await tryDiscordFeature('включение «Путешествий»', 'Проверьте право бота «Администратор».',
    () => guild.client.rest.patch(Routes.guild(guild.id), {
      body: { features: [...current.features, GuildFeature.Discoverable] }, reason: auditReason,
    }) as Promise<APIGuild>);
  return { current: attempt.result ?? current, skipped: attempt.skipped };
}
