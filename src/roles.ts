import { PermissionFlagsBits } from 'discord.js';
import { z } from 'zod';

import { groupByPermission, permissionGroups, permissionLabels } from './permission-labels.js';

type PermissionKey = keyof typeof PermissionFlagsBits;
const keys = Object.keys(PermissionFlagsBits) as PermissionKey[];
const oldExpressionKey = 'ManageEmojisAndStickers';
const expressionKey = 'ManageGuildExpressions';
const state = z.literal([-1, 0, 1]).optional();
const permissionFields = Object.fromEntries(keys.map((key) => {
  const [title, description] = permissionLabels[key];
  return [key, state.meta({ title, description, 'x-editor-group': groupByPermission[key], ...(key === oldExpressionKey ? { deprecated: true } : {}) })];
})) as Record<PermissionKey, typeof state>;
export const permissionsSchema = z.strictObject(permissionFields).meta({ 'x-editor-permissions': true, 'x-editor-permission-groups': permissionGroups });
export type Permissions = z.infer<typeof permissionsSchema>;

export function permissionMasks(permissions: Permissions = {}) {
  let allow = 0n;
  let deny = 0n;
  for (const [key, state] of Object.entries(permissions)) {
    if (key === oldExpressionKey && Object.hasOwn(permissions, expressionKey)) continue;
    const bit = PermissionFlagsBits[key as keyof typeof PermissionFlagsBits];
    if (state === 1) allow |= bit;
    if (state === -1) deny |= bit;
  }
  return { allow: allow.toString(), deny: deny.toString() };
}

export function permissionsFromMasks(allowed: string, denied = '0'): Permissions {
  const allow = BigInt(allowed);
  const deny = BigInt(denied);
  const permissions: Permissions = {};
  for (const [key, bit] of Object.entries(PermissionFlagsBits)) {
    if (key === oldExpressionKey) continue;
    if (deny & bit) permissions[key as keyof Permissions] = -1;
    else if (allow & bit) permissions[key as keyof Permissions] = 1;
  }
  return permissions;
}
