import { adaptDiscordImage } from '../../../infrastructure/filesystem/media-optimize.js';
import { createHash } from 'node:crypto';
import { GuildFeature, RESTJSONErrorCodes, Routes } from 'discord.js';
import type { APIGuildMember, APIRole, Guild } from 'discord.js';
import type { Config } from '../../configuration/schemas/config.schema.js';
import { decodeDataUri } from '../../../shared/utils/data-uri.js';
import { createRoleResolver } from './role-resolver.js';
import { permissionMasks } from '../permissions/permission-masks.js';
import type { Ledger } from '../../state/state.service.js';
import { auditReason } from '../../../shared/constants/audit.js';
import { hasDiscordErrorCode, tryDiscordFeature, withDiscordPermissions } from '../../../infrastructure/discord/adapters/discord-permissions.js';

import { missingDiscordFeature } from '../../../infrastructure/discord/capabilities.js';

const rolePermissionHint = 'Проверьте право «Управлять ролями» и поставьте верхнюю роль бота выше управляемых ролей. Бот может выдавать только те права, которые есть у него самого.';

export function orderedGuildRoles(roles: readonly APIRole[], guildId: string): APIRole[] {
  return roles.toSorted((left, right) => Number(right.id === guildId) - Number(left.id === guildId)
    || left.position - right.position || Number(BigInt(right.id) - BigInt(left.id)));
}

export function configuredRoleOrder(config: Config) {
  const resolver = createRoleResolver(config['virtual-roles']);
  return new Map(Object.entries(config.roles ?? {}).map(([key, spec]) => [key, resolver.merge(spec).position]));
}

function arrangeEditableRoles(roles: readonly APIRole[], requested: ReadonlyMap<string, number | undefined>) {
  const outside = roles.filter(({ id }) => !requested.has(id));
  const configured = roles.filter(({ id }) => requested.has(id));
  const ranked = configured.flatMap((role) => {
    const position = requested.get(role.id);
    return position === undefined ? [] : [{ role, position }];
  }).sort((left, right) => left.position - right.position).values();
  return [...outside, ...configured.map((role) => requested.get(role.id) === undefined ? role : ranked.next().value?.role ?? role)];
}

function targetRolePositions(current: readonly APIRole[], desired: readonly APIRole[], ceiling: number) {
  const positions = current.map(({ position }) => position);
  if (new Set(positions).size === positions.length && positions.every((position) => position >= 1)) return positions;
  if (desired.length < ceiling) return desired.map((_, index) => index + 1);
  let position = 1;
  return desired.map((role, index) => {
    const previous = desired[index - 1];
    if (previous && BigInt(previous.id) < BigInt(role.id)) position++;
    return position < ceiling ? position : undefined;
  });
}

export async function applyRoleOrder(guild: Guild, order: ReadonlyMap<string, number | undefined>, ledger: Ledger) {
  const rest = guild.client.rest;
  const route = Routes.guildRoles(guild.id);
  const requested = new Map([...order].flatMap(([key, position]) => {
    const id = ledger.id('roles', key);
    return id ? [[id, position] as const] : [];
  }));
  const ordered = orderedGuildRoles(await rest.get(route) as APIRole[], guild.id);
  const candidates = ordered.filter((role) => !role.managed && role.id !== guild.id);
  const sameOrder = (left: readonly APIRole[], right: readonly APIRole[]) =>
    left.length === right.length && left.every(({ id }, index) => id === right[index]?.id);
  const allConfiguredInOrder = (live: readonly APIRole[]) => {
    const configured = live.filter(({ id }) => requested.has(id));
    return configured.length === order.size && sameOrder(configured, arrangeEditableRoles(configured, requested));
  };
  if (sameOrder(candidates, arrangeEditableRoles(candidates, requested)) && allConfiguredInOrder(ordered)) return;

  const member = await rest.get(Routes.guildMember(guild.id, guild.client.user.id)) as APIGuildMember;
  const boundary = ordered.findLastIndex((role) => member.roles.includes(role.id));
  const top = ordered[boundary];
  if (!top) return 'Не удалось определить верхнюю роль бота.';

  const editable = ordered.slice(0, boundary)
    .filter((role) => role.id !== guild.id && !role.managed && role.position < top.position);
  const arranged = arrangeEditableRoles(editable, requested);
  const restricted = `Часть порядка недоступна для роли бота «${top.name}».`;
  if (sameOrder(arranged, editable)) return allConfiguredInOrder(ordered) ? undefined : restricted;

  const targets = targetRolePositions(editable, arranged, top.position);
  if (targets.includes(undefined)) return `Discord не предоставил достаточно позиций ниже роли «${top.name}» для заданного порядка.`;
  const moves = arranged.flatMap((role, index) => {
    const position = targets[index];
    return position === undefined || position === role.position ? [] : [{ id: role.id, position }];
  });

  const applied = await withDiscordPermissions(`перестановка ролей ниже «${top.name}»`, rolePermissionHint, async () => {
    try {
      return await rest.patch(route, { body: moves, reason: auditReason }) as APIRole[];
    } catch (error) {
      if (!hasDiscordErrorCode(error, RESTJSONErrorCodes.MissingPermissions)) throw error;
      return undefined;
    }
  });
  if (!applied) return `Discord отклонил перестановку ниже «${top.name}» (50013).`;
  const live = orderedGuildRoles(applied, guild.id);
  const editableIds = new Set(editable.map(({ id }) => id));
  if (!sameOrder(live.filter(({ id }) => editableIds.has(id)), arranged) || !allConfiguredInOrder(live)) {
    return 'Discord сохранил доступные позиции, но итоговый порядок отличается от конфигурации.';
  }
}

export async function applyRoles(guild: Guild, config: Config, ledger: Ledger, roles: APIRole[]) {
  const rest = guild.client.rest;
  const route = Routes.guildRoles(guild.id);
  const resolver = createRoleResolver(config['virtual-roles']);
  const desired = Object.entries(config.roles ?? {}).map(([key, spec]) => [key, { ...resolver.merge(spec), id: spec.id }] as const)
    .sort(([, left], [, right]) => (right.position ?? 0) - (left.position ?? 0));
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
    const missing = icon === null ? undefined : missingDiscordFeature(features, GuildFeature.RoleIcons);
    if (missing) {
      skipped.push(`«${key}»: ${missing}`);
      continue;
    }
    const value = changedRoleIcon(await adaptDiscordImage(icon, 'role-icon'), role.icon);
    if (value === undefined) continue;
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
