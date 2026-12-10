import { isDeepStrictEqual } from 'node:util';
import { ChannelFlags, PermissionFlagsBits, RESTJSONErrorCodes, Routes } from 'discord.js';
import type { APIGuild, Guild } from 'discord.js';
import { guildChannelFields } from '../../configuration/schemas/config.schema.js';
import { resolveChannel } from '../../configuration/config.normalizer.js';
import type { ChannelConfig, Config } from '../../configuration/schemas/config.schema.js';
import { channelKinds, channelTypes, supportsChannelType, webhookChannelTypes } from './channel-types.js';
import { availableBitrate, channelOptions } from './channel-options.js';
import type { ChannelKind } from './channel-types.js';
import { createRoleResolver } from '../roles/role-resolver.js';
import { permissionMasks } from '../permissions/permission-masks.js';
import type { Permissions } from '../permissions/permission-masks.js';
import type { Ledger } from '../../state/state.service.js';
import { lookupId } from '../../state/resource-bindings.js';
import type { ChannelRow, Overwrite } from '../../../shared/types/channel-row.js';
import { categoriesFirst } from '../categories/category-order.js';
import { auditReason } from '../../../shared/constants/audit.js';
import { hasDiscordErrorCode, withDiscordPermissions } from '../../../infrastructure/discord/adapters/discord-permissions.js';

const staticPermissions = PermissionFlagsBits.SendMessages | PermissionFlagsBits.SendMessagesInThreads
  | PermissionFlagsBits.CreatePublicThreads | PermissionFlagsBits.CreatePrivateThreads;
const untrackedChannelTypes = new Set([10, 11, 12]);
const channelPermissionHint = 'Проверьте «Управлять каналами» в канале и его категории. Для изменения прав канала также нужно «Управлять ролями».';

export function supportedKind(type: number): ChannelKind | undefined {
  return channelKinds.find((key) => channelTypes[key] === type);
}

export async function deleteGuildChannel(guild: Guild, id: string, operation: string, reason = auditReason): Promise<boolean> {
  try {
    await withDiscordPermissions(operation,
      'Проверьте право «Управлять каналами» в старом канале и его категории.',
      () => guild.client.rest.delete(Routes.channel(id), { reason }));
    return true;
  } catch (error) {
    if (!hasDiscordErrorCode(error, RESTJSONErrorCodes.UnknownChannel)) throw error;
    return false;
  }
}

function normalizedName(name: string, type: ChannelKind) {
  return supportsChannelType(webhookChannelTypes, type) ? name.toLowerCase().replace(/\s+/gu, '-') : name;
}

function channelOverwrites(guildId: string, resolver: ReturnType<typeof createRoleResolver<Permissions>>, entry: ChannelConfig, ledger: Ledger,
  base: Overwrite[], managedRoles: Set<string>): Overwrite[] | undefined {
  if (entry.overwrites === undefined && entry.static === undefined) return undefined;
  const overwrites = new Map(base
    .filter((overwrite) => entry.overwrites === undefined || overwrite.type === 1 || !managedRoles.has(overwrite.id))
    .map((overwrite) => [overwrite.id, overwrite]));
  for (const [key, policy] of Object.entries(entry.overwrites ?? {})) {
    const id = key === '@everyone' ? guildId : lookupId(ledger, 'roles', key);
    overwrites.set(id, { id, type: 0, ...permissionMasks(resolver.merge(policy).permissions) });
  }
  if (entry.static !== undefined) {
    if (!overwrites.has(guildId)) overwrites.set(guildId, { id: guildId, type: 0, allow: '0', deny: '0' });
    for (const [id, overwrite] of overwrites) {
      overwrites.set(id, {
        ...overwrite, allow: (BigInt(overwrite.allow) & ~staticPermissions).toString(),
        deny: (BigInt(overwrite.deny) | (id === guildId ? staticPermissions : 0n)).toString(),
      });
    }
  }
  return [...overwrites.values()].sort((left, right) => left.id.localeCompare(right.id));
}

export async function applyChannels(guild: Guild, config: Config, ledger: Ledger, channels: ChannelRow[],
  topics: ReadonlyMap<string, string | null>,
  allowRecreate: boolean, currentGuild: APIGuild,
  phase?: 'base' | 'community') {
  const rest = guild.client.rest;
  const route = Routes.guildChannels(guild.id);
  const managedRoles = new Set([guild.id, ...Object.keys(config.roles ?? {}).map((key) => lookupId(ledger, 'roles', key))]);
  const community = ['announcement', 'stage', 'forum', 'media'];
  const entries = categoriesFirst(Object.entries(config.channels ?? {})
    .filter(([, entry]) => phase === undefined || community.includes(entry.type) === (phase === 'community')));
  const protectedFields = guildChannelFields.flatMap((field) => {
    const id = currentGuild[field];
    return id && config.guild?.[field] === undefined ? [id] : [];
  });
  const resolver = createRoleResolver(config['virtual-roles']);
  const skipped: string[] = [];
  for (const [key, entry] of entries) {
    const parentId = entry.parent ? lookupId(ledger, 'channels', entry.parent) : null;
    const name = normalizedName(entry.name, entry.type);
    const type = channelTypes[entry.type];
    const candidates = channels.filter((channel) => !untrackedChannelTypes.has(channel.type));
    const named = (channel: ChannelRow) => normalizedName(channel.name, entry.type) === name
      && (channel.parent_id ?? null) === parentId;
    const current = ledger.find('channels', key, candidates,
      (channel) => channel.id, (channel) => channel.type === type && named(channel), entry.id)
      ?? ledger.find('channels', key, candidates, (channel) => channel.id,
        (channel) => (channel.type === 4) === (type === 4) && named(channel), entry.id);
    const category = parentId ? channels.find((item) => item.id === parentId) : undefined;
    const base = current?.permission_overwrites ?? category?.permission_overwrites ?? [];
    const overwrites = channelOverwrites(guild.id, resolver, entry, ledger, base, managedRoles);
    const topic = topics.get(key);
    const limit = availableBitrate(entry.type, currentGuild);
    if (entry.bitrate !== undefined && entry.bitrate > limit && entry.bitrate !== current?.bitrate) {
      skipped.push(`«${key}»: битрейт ${entry.bitrate / 1000} кбит/с недоступен (максимум ${limit / 1000} кбит/с).`);
    }
    const { options, changes } = channelOptions(entry, current, ledger, limit);
    const body = {
      name: entry.name, type, parent_id: entry.type === 'category' ? undefined : parentId,
      topic, permission_overwrites: overwrites,
    };
    const changed = current && (
      normalizedName(current.name, entry.type) !== name || current.type !== type || (current.parent_id ?? null) !== parentId
      || (topic !== undefined && (current.topic ?? null) !== topic)
      || Object.keys(changes).length > 0
      || (overwrites !== undefined && !isDeepStrictEqual(
        [...(current.permission_overwrites ?? [])].sort((a, b) => a.id.localeCompare(b.id)), overwrites,
      ))
    );
    if (changed && entry['on-change'] === 'recreate' && !entry.id) {
      if (!allowRecreate) throw new Error(`«${key}» требует пересоздания. Для удаления старого канала с сообщениями передайте recreate:true.`);
      if (protectedFields.includes(current.id)) throw new Error(`На канал «${key}» ссылаются настройки сервера. Укажите эти ссылки в секции guild.`);
      if (current.type === 4) throw new Error(`Категорию «${key}» нельзя удалить пересозданием канала.`);
      const replacement = await withDiscordPermissions(`пересоздание канала ${key}`, channelPermissionHint,
        () => rest.post(route, { body: { ...body, ...options, available_tags: options.available_tags?.map(({ id: _id, ...tag }) => tag),
          flags: entry['require-post-tag'] ? ChannelFlags.RequireTag : undefined, permission_overwrites: overwrites ?? current.permission_overwrites }, reason: auditReason })) as ChannelRow;
      await ledger.bind('channels', key, replacement.id, current.id);
      channels.push(replacement);
      continue;
    }
    if (!current) {
      const created = await withDiscordPermissions(`создание канала ${key}`, channelPermissionHint,
        () => rest.post(route, { body: { ...body, ...options }, reason: auditReason })) as ChannelRow;
      await ledger.bind('channels', key, created.id);
      channels.push(created);
      continue;
    }
    if (changed) {
      const changingType = current.type !== type;
      const convertible = (type === 0 || type === 5) && (current.type === 0 || current.type === 5);
      if (changingType && !convertible) {
        throw new Error(`Смена типа «${key}» требует on-change: recreate или другого ключа.`);
      }
      const updated = await withDiscordPermissions(`изменение канала ${key}`, channelPermissionHint,
        () => rest.patch(Routes.channel(current.id), {
          body: { ...body, ...changes, type: changingType ? type : undefined }, reason: auditReason,
        })) as ChannelRow;
      const index = channels.indexOf(current);
      if (index >= 0) channels[index] = updated;
    }
    await ledger.bind('channels', key, current.id);
  }
  const positions = entries.flatMap(([key, spec]) => {
    const id = lookupId(ledger, 'channels', key);
    const current = channels.find((channel) => channel.id === id);
    return spec.position !== undefined && current?.position !== spec.position ? [{ id, position: spec.position }] : [];
  });
  if (positions.length) await withDiscordPermissions('перестановка каналов', channelPermissionHint,
    () => rest.patch(route, { body: positions, reason: auditReason }));
  return skipped;
}

export function channelId(config: Config, ledger: Ledger, ref: string): string {
  return lookupId(ledger, 'channels', resolveChannel(ref, config));
}
