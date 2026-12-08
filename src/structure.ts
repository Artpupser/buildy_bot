import { isDeepStrictEqual } from 'node:util';
import { createHash } from 'node:crypto';
import { GuildFeature, PermissionFlagsBits, RESTJSONErrorCodes, Routes } from 'discord.js';
import type { APIGuildMember, APIRole, Guild } from 'discord.js';
import { guildChannelFields, resolveChannel } from './config.js';
import type { ChannelConfig, Config } from './config.js';
import { decodeDataUri } from './files.js';
import { channelKinds, channelTypes, supportsChannelType, webhookChannelTypes } from './channels.js';
import type { ChannelKind } from './channels.js';
import { createRoleResolver } from './role-resolver.js';
import { permissionMasks } from './roles.js';
import type { Permissions } from './roles.js';
import type { Ledger } from './state.js';
import { hasDiscordErrorCode, withDiscordPermissions } from './discord-permissions.js';

export const auditReason = 'Builder Discord Bot: YAML configuration';
const staticPermissions = PermissionFlagsBits.SendMessages | PermissionFlagsBits.SendMessagesInThreads
  | PermissionFlagsBits.CreatePublicThreads | PermissionFlagsBits.CreatePrivateThreads;
const untrackedChannelTypes = new Set([10, 11, 12]);
const rolePermissionHint = 'Проверьте право «Управлять ролями» и поставьте верхнюю роль бота выше управляемых ролей. Бот может выдавать только те права, которые есть у него самого.';
const channelPermissionHint = 'Проверьте «Управлять каналами» в канале и его категории. Для изменения прав канала также нужно «Управлять ролями».';

interface Overwrite {
  id: string;
  type: 0 | 1;
  allow: string;
  deny: string;
}

export interface ChannelRow {
  id: string;
  name: string;
  type: number;
  position: number;
  parent_id?: string | null;
  topic?: string | null;
  nsfw?: boolean;
  rate_limit_per_user?: number;
  bitrate?: number;
  user_limit?: number;
  permission_overwrites?: Overwrite[];
}

export function supportedKind(type: number): ChannelKind | undefined {
  return channelKinds.find((key) => channelTypes[key] === type);
}

export async function fetchStructure(guild: Guild) {
  const rest = guild.client.rest;
  const [roles, channels] = await Promise.all([
    rest.get(Routes.guildRoles(guild.id)) as Promise<APIRole[]>,
    rest.get(Routes.guildChannels(guild.id)) as Promise<ChannelRow[]>,
  ]);
  return { roles, channels };
}

export function lookupId(ledger: Ledger, kind: 'roles' | 'channels' | 'emojis', key: string): string {
  const id = ledger.id(kind, key);
  if (!id) throw new Error(`Объект «${key}» (${kind}) ещё не настроен.`);
  return id;
}

export function orderedGuildRoles(roles: readonly APIRole[], guildId: string): APIRole[] {
  return roles.toSorted((left, right) => Number(right.id === guildId) - Number(left.id === guildId)
    || left.position - right.position || Number(BigInt(right.id) - BigInt(left.id)));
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

async function applyRoleOrder(guild: Guild, roles: APIRole[], requested: ReadonlyMap<string, { key: string; position: number }>) {
  const ordered = orderedGuildRoles(roles, guild.id);
  const current = ordered.flatMap(({ id }, index) => {
    const entry = requested.get(id);
    return entry ? [{ ...entry, id, index }] : [];
  });
  const desired = current.toSorted((left, right) => left.position - right.position);
  const moves = desired.flatMap((entry, order) => {
    const slot = current[order];
    return slot && slot.id !== entry.id ? [{ ...entry, target: slot.index }] : [];
  });
  if (!moves.length) return;

  const rest = guild.client.rest;
  const member = await rest.get(Routes.guildMember(guild.id, guild.client.user.id)) as APIGuildMember;
  const boundary = Math.max(0, ordered.findLastIndex((role) => member.roles.includes(role.id)));
  const top = ordered[boundary]?.name ?? '@everyone';
  const protectedMove = moves.find((move) => move.index >= boundary || move.target >= boundary);
  if (protectedMove) {
    throw new Error(`Роль «${protectedMove.key}» нельзя переставить в заданном порядке. Роли, которые меняют позицию, должны оставаться ниже верхней роли бота «${top}».`);
  }
  const result = await withDiscordPermissions(`перестановка ролей ниже «${top}»`,
    'Проверьте право «Управлять ролями» и актуальный порядок ролей в настройках Discord.',
    () => rest.patch(Routes.guildRoles(guild.id), {
      body: moves.map(({ id, target }) => ({ id, position: target })), reason: auditReason,
    })) as APIRole[];
  const applied = orderedGuildRoles(result, guild.id).filter(({ id }) => requested.has(id));
  if (applied.length !== desired.length || desired.some((role, index) => role.id !== applied[index]?.id)) {
    throw new Error('Discord не сохранил заданный порядок ролей. Проверьте иерархию ролей на сервере и повторите /builder restore.');
  }
}

export async function applyRoles(guild: Guild, config: Config, ledger: Ledger, roles: APIRole[], features: readonly string[]) {
  const rest = guild.client.rest;
  const route = Routes.guildRoles(guild.id);
  const resolver = createRoleResolver(config['virtual-roles']);
  const desired = Object.entries(config.roles ?? {}).map(([key, spec]) => [key, resolver.merge(spec)] as const)
    .sort(([, left], [, right]) => (right.position ?? 0) - (left.position ?? 0));
  const requested = new Map<string, { key: string; position: number }>();
  let created = false;
  if (config.everyone) {
    const { permissions } = resolver.merge(config.everyone);
    if (permissions !== undefined) {
      const current = roles.find((entry) => entry.id === guild.id);
      const value = permissionMasks(permissions).allow;
      if (current?.permissions !== value) {
        await withDiscordPermissions('изменение прав @everyone', rolePermissionHint,
          () => rest.patch(Routes.guildRole(guild.id, guild.id), { body: { permissions: value }, reason: auditReason }));
      }
    }
  }
  for (const [key, entry] of desired) {
    const current = ledger.find('roles', key, roles.filter((role) => !role.managed && role.id !== guild.id),
      (role) => role.id, (role) => role.name === entry.name);
    const icon = changedRoleIcon(entry.icon, current?.icon);
    if (icon && !features.includes(GuildFeature.RoleIcons)) {
      throw new Error(`Не удалось настроить значок роли «${key}»: Discord не включил возможность ROLE_ICONS на сервере.`);
    }
    const { permissions } = entry;
    const primaryColor = entry.color === undefined ? undefined : Number.parseInt(entry.color.slice(1), 16);
    const colors = primaryColor === undefined ? undefined : {
      primary_color: primaryColor, secondary_color: current?.colors?.secondary_color ?? null,
      tertiary_color: current?.colors?.tertiary_color ?? null,
    };
    const body = {
      name: entry.name, permissions: permissions === undefined ? undefined : permissionMasks(permissions).allow,
      colors, icon, hoist: entry.hoist, mentionable: entry.mentionable,
    };
    let role: APIRole;
    if (!current) {
      role = await withDiscordPermissions(`создание роли ${key}`, rolePermissionHint,
        () => rest.post(route, { body, reason: auditReason })) as APIRole;
      roles.push(role);
      created = true;
    } else {
      role = current;
      const changes = {
        name: role.name !== body.name ? body.name : undefined,
        permissions: role.permissions !== body.permissions ? body.permissions : undefined,
        colors: primaryColor !== (role.colors?.primary_color ?? role.color) ? body.colors : undefined,
        icon: body.icon,
        hoist: role.hoist !== body.hoist ? body.hoist : undefined,
        mentionable: role.mentionable !== body.mentionable ? body.mentionable : undefined,
      };
      if (Object.values(changes).some((value) => value !== undefined)) {
        await withDiscordPermissions(`изменение роли ${key}`, rolePermissionHint,
          () => rest.patch(Routes.guildRole(guild.id, current.id), { body: changes, reason: auditReason }));
      }
    }
    await ledger.bind('roles', key, role.id);
    if (entry.position !== undefined) requested.set(role.id, { key, position: entry.position });
  }
  if (requested.size > 1) {
    const current = created ? await rest.get(route) as APIRole[] : roles;
    await applyRoleOrder(guild, current, requested);
  }
}

function changedRoleIcon(icon: string | null | undefined, current: string | null | undefined) {
  if (icon === null) return current ? null : undefined;
  if (icon === undefined) return;
  const hash = createHash('md5').update(decodeDataUri(icon).bytes).digest('hex');
  if (hash !== current) return icon;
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
  allowRecreate: boolean, currentGuildChannels: Partial<Record<typeof guildChannelFields[number], string | null>>,
  phase?: 'base' | 'community') {
  const rest = guild.client.rest;
  const route = Routes.guildChannels(guild.id);
  const managedRoles = new Set([guild.id, ...Object.keys(config.roles ?? {}).map((key) => lookupId(ledger, 'roles', key))]);
  const community = ['announcement', 'stage', 'forum', 'media'];
  const entries = Object.entries(config.channels ?? {})
    .filter(([, entry]) => phase === undefined || community.includes(entry.type) === (phase === 'community'))
    .sort(([, left], [, right]) => Number(right.type === 'category') - Number(left.type === 'category'));
  const protectedFields = guildChannelFields.flatMap((field) => {
    const id = currentGuildChannels[field];
    return id && config.guild?.[field] === undefined ? [id] : [];
  });
  const resolver = createRoleResolver(config['virtual-roles']);
  for (const [key, entry] of entries) {
    const parentId = entry.parent ? lookupId(ledger, 'channels', entry.parent) : null;
    const name = normalizedName(entry.name, entry.type);
    const type = channelTypes[entry.type];
    const candidates = channels.filter((channel) => !untrackedChannelTypes.has(channel.type));
    const named = (channel: ChannelRow) => normalizedName(channel.name, entry.type) === name
      && (channel.parent_id ?? null) === parentId;
    const current = ledger.find('channels', key, candidates,
      (channel) => channel.id, (channel) => channel.type === type && named(channel))
      ?? ledger.find('channels', key, candidates, (channel) => channel.id,
        (channel) => (channel.type === 4) === (type === 4) && named(channel));
    const category = parentId ? channels.find((item) => item.id === parentId) : undefined;
    const base = current?.permission_overwrites ?? category?.permission_overwrites ?? [];
    const overwrites = channelOverwrites(guild.id, resolver, entry, ledger, base, managedRoles);
    const topic = topics.get(key);
    const body = {
      name: entry.name, type, parent_id: entry.type === 'category' ? undefined : parentId,
      topic, nsfw: entry.nsfw, rate_limit_per_user: entry.slowmode,
      bitrate: entry.bitrate, user_limit: entry['user-limit'], permission_overwrites: overwrites,
    };
    const changed = current && (
      normalizedName(current.name, entry.type) !== name || current.type !== type || (current.parent_id ?? null) !== parentId
      || (topic !== undefined && (current.topic ?? null) !== topic)
      || (entry.nsfw !== undefined && (current.nsfw ?? false) !== entry.nsfw)
      || (entry.slowmode !== undefined && (current.rate_limit_per_user ?? 0) !== entry.slowmode)
      || (entry.bitrate !== undefined && current.bitrate !== entry.bitrate)
      || (entry['user-limit'] !== undefined && (current.user_limit ?? 0) !== entry['user-limit'])
      || (overwrites !== undefined && !isDeepStrictEqual(
        [...(current.permission_overwrites ?? [])].sort((a, b) => a.id.localeCompare(b.id)), overwrites,
      ))
    );
    if (changed && entry['on-change'] === 'recreate') {
      if (!allowRecreate) throw new Error(`«${key}» требует пересоздания. Для удаления старого канала с сообщениями передайте recreate:true.`);
      if (protectedFields.includes(current.id)) throw new Error(`На канал «${key}» ссылаются настройки сервера. Укажите эти ссылки в секции guild.`);
      if (current.type === 4) throw new Error(`Категорию «${key}» нельзя удалить пересозданием канала.`);
      const replacement = await withDiscordPermissions(`пересоздание канала ${key}`, channelPermissionHint,
        () => rest.post(route, { body: { ...body, permission_overwrites: overwrites ?? current.permission_overwrites }, reason: auditReason })) as ChannelRow;
      await ledger.bind('channels', key, replacement.id, current.id);
      channels.push(replacement);
      continue;
    }
    if (!current) {
      const created = await withDiscordPermissions(`создание канала ${key}`, channelPermissionHint,
        () => rest.post(route, { body, reason: auditReason })) as ChannelRow;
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
          body: { ...body, type: changingType ? type : undefined }, reason: auditReason,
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
}

export function channelId(config: Config, ledger: Ledger, ref: string): string {
  return lookupId(ledger, 'channels', resolveChannel(ref, config));
}
