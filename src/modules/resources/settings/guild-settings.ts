import { isDeepStrictEqual } from 'node:util';
import { adaptDiscordImage } from '../../../infrastructure/filesystem/media-optimize.js';
import { GuildFeature, Routes } from 'discord.js';
import type { APIGuild, Guild } from 'discord.js';
import { guildChannelFields, guildImageFields, mutableFeatures } from '../../configuration/schemas/config.schema.js';
import type { Config } from '../../configuration/schemas/config.schema.js';
import { tryDiscordFeature, withDiscordPermissions } from '../../../infrastructure/discord/adapters/discord-permissions.js';
import type { Ledger } from '../../state/state.service.js';
import { auditReason } from '../../../shared/constants/audit.js';
import { channelId } from '../channels/channel.resource.js';
import { guildImageFeature, guildImageLabels, missingDiscordFeature } from '../../../infrastructure/discord/capabilities.js';

const communitySetupFields = ['verification_level', 'default_message_notifications', 'explicit_content_filter',
  'rules_channel_id', 'public_updates_channel_id'] as const;
const guildPermissionHint = 'Проверьте право бота «Управлять сервером».';

export async function applyGuildSettings(guild: Guild, config: Config, ledger: Ledger, current: APIGuild): Promise<APIGuild> {
  if (!config.guild) return current;
  const { features: desiredFeatures, discoverable, ...desired } = config.guild;
  for (const field of guildImageFields) delete desired[field];
  for (const field of guildChannelFields) {
    const ref = desired[field];
    if (typeof ref === 'string') desired[field] = channelId(config, ledger, ref);
  }
  const body: Record<string, unknown> = {};
  for (const [field, value] of Object.entries(desired)) {
    if (value !== current[field as keyof APIGuild]) body[field] = value;
  }
  const features = new Set<string>(current.features);
  if (desiredFeatures !== undefined) {
    for (const feature of mutableFeatures) {
      if (feature !== GuildFeature.Discoverable) features.delete(feature);
    }
    for (const feature of desiredFeatures) {
      if (feature !== GuildFeature.Discoverable) features.add(feature);
    }
  }
  if (desiredFeatures !== undefined && !features.has(GuildFeature.Community)) {
    features.delete(GuildFeature.Discoverable);
  }
  if (!isDeepStrictEqual([...features].sort(), [...current.features].sort())) body.features = [...features];
  const enablingCommunity = features.has(GuildFeature.Community) && !current.features.includes(GuildFeature.Community);
  if (enablingCommunity) {
    for (const field of communitySetupFields) {
      body[field] = desired[field] === undefined ? current[field] : desired[field];
    }
  }
  if (!Object.keys(body).length) return current;
  return withDiscordPermissions(enablingCommunity ? 'включение сообщества' : 'настройка сервера', guildPermissionHint,
    () => guild.client.rest.patch(Routes.guild(guild.id), { body, reason: auditReason }) as Promise<APIGuild>);
}

export async function applyGuildImage(guild: Guild, field: typeof guildImageFields[number], value: string | null, current: APIGuild) {
  if (value === current[field]) return { current };
  const unavailable = value === null ? undefined : missingDiscordFeature(current.features, guildImageFeature(field, value));
  if (unavailable) return { current, skipped: unavailable };
  const upload = await adaptDiscordImage(value, 'guild');
  const skipped = typeof upload === 'string' ? missingDiscordFeature(current.features, guildImageFeature(field, upload)) : undefined;
  if (skipped) return { current, skipped };
  const attempt = await tryDiscordFeature(guildImageLabels[field], guildPermissionHint,
    () => guild.client.rest.patch(Routes.guild(guild.id), { body: { [field]: upload }, reason: auditReason }) as Promise<APIGuild>);
  return { current: attempt.result ?? current, skipped: attempt.skipped };
}
