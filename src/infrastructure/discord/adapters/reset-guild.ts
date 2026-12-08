import { GuildFeature, PermissionsBitField, RESTJSONErrorCodes, Routes } from 'discord.js';
import type { APIGuild, APIGuildMember, Guild } from 'discord.js';
import { guildChannelFields, guildImageFields, mutableFeatures } from '../../../modules/configuration/schemas/config.schema.js';
import { hasDiscordErrorCode, withDiscordPermissions } from './discord-permissions.js';
import { fetchAutoMod } from '../../../modules/resources/automod/automod.resource.js';
import { auditReason } from '../../../shared/constants/audit.js';
import { deleteGuildChannel } from '../../../modules/resources/channels/channel.resource.js';
import { fetchGuild, fetchStructure } from '../../../modules/snapshots/snapshot.repository.js';
import { orderedGuildRoles } from '../../../modules/resources/roles/role.resource.js';

const reason = auditReason + ' / reset';
const settingsHint = 'Проверьте права бота «Управлять сервером» и «Управлять ролями».';

async function resetSettings(guild: Guild, current: APIGuild) {
  const rest = guild.client.rest;
  const guildRoute = Routes.guild(guild.id);
  if (current.features.includes(GuildFeature.Community)) {
    await rest.put(Routes.guildOnboarding(guild.id), {
      body: { enabled: false, prompts: [], default_channel_ids: [], mode: 0 }, reason,
    });
    await rest.patch(Routes.guildWelcomeScreen(guild.id), {
      body: { enabled: false, welcome_channels: [], description: null }, reason,
    });
  }
  const features = current.features.filter((feature) => !mutableFeatures.some((editable) => editable === feature));
  if (features.length !== current.features.length) await rest.patch(guildRoute, { body: { features }, reason });

  await rest.patch(Routes.guildWidgetSettings(guild.id), { body: { enabled: false, channel_id: null }, reason });
  if (current.incidents_data?.invites_disabled_until || current.incidents_data?.dms_disabled_until) {
    await rest.put(Routes.guildIncidentActions(guild.id), { body: { invites_disabled_until: null, dms_disabled_until: null }, reason });
  }
  const desired = {
    ...Object.fromEntries([...guildChannelFields, ...guildImageFields].map((field) => [field, null])),
    description: null, verification_level: 0, explicit_content_filter: 0, default_message_notifications: 1,
    afk_timeout: 300, system_channel_flags: 0, premium_progress_bar_enabled: false,
  };
  const body = Object.fromEntries(Object.entries(desired).filter(([field, value]) => (current[field as keyof APIGuild] ?? null) !== value));
  if (Object.keys(body).length) await rest.patch(guildRoute, { body, reason });
}

async function deleteIfPresent(action: () => Promise<unknown>, missing: RESTJSONErrorCodes): Promise<boolean> {
  try {
    await action();
    return true;
  } catch (error) {
    if (!hasDiscordErrorCode(error, missing)) throw error;
    return false;
  }
}

export async function resetGuild(guild: Guild, originChannel: string) {
  const rest = guild.client.rest;
  const [current, snapshot, member, autoMod] = await Promise.all([
    fetchGuild(guild), fetchStructure(guild),
    rest.get(Routes.guildMember(guild.id, guild.client.user.id)) as Promise<APIGuildMember>,
    fetchAutoMod(guild),
  ]);
  const held = new Set([guild.id, ...member.roles]);
  const ordered = orderedGuildRoles(snapshot.roles, guild.id);
  const ceiling = ordered.findLastIndex((role) => held.has(role.id));
  const permissions = new PermissionsBitField(ordered.filter((role) => held.has(role.id))
    .reduce((all, role) => all | BigInt(role.permissions), 0n));
  if (!permissions.has(['ManageGuild', 'ManageChannels', 'ManageRoles'])) {
    throw new Error('Для очистки боту нужны права «Управлять сервером», «Управлять каналами» и «Управлять ролями».');
  }
  await withDiscordPermissions('сброс настроек сервера', settingsHint, () => resetSettings(guild, current));
  for (const rule of autoMod) {
    await withDiscordPermissions(`удаление правила AutoMod «${rule.name}»`, settingsHint,
      () => rest.delete(Routes.guildAutoModerationRule(guild.id, rule.id), { reason }));
  }

  let roles = 0;
  let protectedRoles = 0;
  for (const [index, role] of ordered.entries()) {
    if (role.id === guild.id) continue;
    if (role.managed || held.has(role.id) || index >= ceiling) {
      protectedRoles++;
      continue;
    }
    if (await withDiscordPermissions(`удаление роли «${role.name}»`, 'Проверьте иерархию ролей бота.',
      () => deleteIfPresent(() => rest.delete(Routes.guildRole(guild.id, role.id), { reason }), RESTJSONErrorCodes.UnknownRole))) roles++;
  }
  const orderedChannels = snapshot.channels.toSorted((left, right) =>
    Number(left.id === originChannel) - Number(right.id === originChannel)
    || Number(left.type === 4) - Number(right.type === 4));
  let channels = 0;
  for (const channel of orderedChannels) {
    if (await deleteGuildChannel(guild, channel.id, `удаление канала «${channel.name}»`, reason)) channels++;
  }
  const everyone = ordered.find((role) => role.id === guild.id);
  if (everyone && everyone.permissions !== PermissionsBitField.Default.toString()) {
    await withDiscordPermissions('сброс прав @everyone', settingsHint,
      () => rest.patch(Routes.guildRole(guild.id, guild.id), { body: { permissions: PermissionsBitField.Default.toString() }, reason }));
  }
  return { roles, protectedRoles, channels };
}
