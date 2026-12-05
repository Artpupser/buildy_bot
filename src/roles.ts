import { PermissionFlagsBits } from 'discord.js';
import { z } from 'zod';

const keys = Object.keys(PermissionFlagsBits) as (keyof typeof PermissionFlagsBits)[];
const permissionKeys = z.enum(keys);
export const permissionsSchema = z.partialRecord(permissionKeys, z.literal([-1, 0, 1]))
  .meta({ 'x-editor-permissions': keys });
export type Permissions = z.infer<typeof permissionsSchema>;

export function permissionMasks(permissions: Permissions = {}) {
  let allow = 0n;
  let deny = 0n;
  for (const [key, state] of Object.entries(permissions)) {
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
    if (deny & bit) permissions[key as keyof Permissions] = -1;
    else if (allow & bit) permissions[key as keyof Permissions] = 1;
  }
  return permissions;
}
