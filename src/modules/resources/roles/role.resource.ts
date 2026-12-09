import { createHash } from 'node:crypto';
import { GuildFeature, Routes } from 'discord.js';
import type { APIGuildMember, APIRole, Guild } from 'discord.js';
import type { Config } from '../../configuration/schemas/config.schema.js';
import { decodeDataUri } from '../../../shared/utils/data-uri.js';
import { createRoleResolver } from './role-resolver.js';
import { permissionMasks } from '../permissions/permission-masks.js';
import type { Ledger } from '../../state/state.service.js';
import { auditReason } from '../../../shared/constants/audit.js';
import { tryDiscordFeature, withDiscordPermissions } from '../../../infrastructure/discord/adapters/discord-permissions.js';

import { missingDiscordFeature } from '../../../infrastructure/discord/capabilities.js';

const rolePermissionHint = 'Проверьте право «Управлять ролями» и поставьте верхнюю роль бота выше управляемых ролей. Бот может выдавать только те права, которые есть у него самого.';

export function orderedGuildRoles(roles: readonly APIRole[], guildId: string): APIRole[] {
  return roles.toSorted((left, right) => Number(right.id === guildId) - Number(left.id === guildId)
    || left.position - right.position || Number(BigInt(right.id) - BigInt(left.id)));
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

export async function applyRoles(guild: Guild, config: Config, ledger: Ledger, roles: APIRole[]) {
  const rest = guild.client.rest;
  const route = Routes.guildRoles(guild.id);
  const resolver = createRoleResolver(config['virtual-roles']);
  const desired = Object.entries(config.roles ?? {}).map(([key, spec]) => [key, { ...resolver.merge(spec), id: spec.id }] as const)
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
      (role) => role.id, (role) => role.name === entry.name, entry.id);
    const { permissions } = entry;
    const primaryColor = entry.color === undefined ? undefined : Number.parseInt(entry.color.slice(1), 16);
    const colors = primaryColor === undefined ? undefined : {
      primary_color: primaryColor, secondary_color: current?.colors?.secondary_color ?? null,
      tertiary_color: current?.colors?.tertiary_color ?? null,
    };
    const body = {
      name: entry.name, permissions: permissions === undefined ? undefined : permissionMasks(permissions).allow,
      colors, hoist: entry.hoist, mentionable: entry.mentionable,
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

export function configuredRoleIcons(config: Config) {
  const resolver = createRoleResolver(config['virtual-roles']);
  return Object.entries(config.roles ?? {}).flatMap(([key, spec]) => {
    const { icon } = resolver.merge(spec);
    return icon === undefined ? [] : [{ key, icon }];
  });
}

export async function applyRoleIcons(guild: Guild, icons: ReturnType<typeof configuredRoleIcons>, ledger: Ledger,
  roles: APIRole[], features: readonly string[]) {
  const skipped: string[] = [];
  for (const { key, icon } of icons) {
    const role = roles.find(({ id }) => id === ledger.id('roles', key));
    if (!role) throw new Error(`Не найдена роль «${key}» для настройки значка.`);
    const value = changedRoleIcon(icon, role.icon);
    if (value === undefined) continue;
    const missing = value === null ? undefined : missingDiscordFeature(features, GuildFeature.RoleIcons);
    if (missing) {
      skipped.push(`«${key}»: ${missing}`);
      continue;
    }
    const attempt = await tryDiscordFeature(`настройка значка роли «${key}»`, rolePermissionHint,
      () => guild.client.rest.patch(Routes.guildRole(guild.id, role.id), { body: { icon: value }, reason: auditReason }));
    if (attempt.skipped) skipped.push(`«${key}»: ${attempt.skipped}`);
  }
  return skipped.length ? skipped.join(' ') : undefined;
}

function changedRoleIcon(icon: string | null | undefined, current: string | null | undefined) {
  if (icon === null) return current ? null : undefined;
  if (icon === undefined) return;
  const hash = createHash('md5').update(decodeDataUri(icon).bytes).digest('hex');
  if (hash !== current) return icon;
}
