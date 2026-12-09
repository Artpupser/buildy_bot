import { discordIdPattern } from '../../../shared/constants/discord-id.js';
import { parseConfigValue, serializeConfigValue } from '../../../shared/utils/config-codec.js';

const resourceKinds = ['channels', 'roles'] as const;
type ResourceIds = Record<string, string | string[]>;

type IdMap = Record<typeof resourceKinds[number], ResourceIds> & { protected_roles?: string[] };
type NamedResource = { name: string; id: string };

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isDiscordId(value: unknown): value is string {
  return typeof value === 'string' && discordIdPattern.test(value);
}

function namedIds(resources: readonly NamedResource[]): ResourceIds {
  const ids = new Map<string, [string, ...string[]]>();
  for (const { name, id } of resources) {
    const group = ids.get(name);
    if (group) group.push(id);
    else ids.set(name, [id]);
  }
  return Object.fromEntries([...ids].map(([name, group]) => [name, group.length === 1 ? group[0] : group]));
}

export function exportResourceIds(channels: readonly NamedResource[], roles: readonly NamedResource[], protectedRoles: readonly string[]) {
  return serializeConfigValue({
    channels: namedIds(channels), roles: namedIds(roles),
    ...(protectedRoles.length ? { protected_roles: protectedRoles } : {}),
  }, 'toon');
}

export function readResourceIds(source: string): IdMap {
  const value = parseConfigValue(source, 'toon');
  if (!isRecord(value) || !resourceKinds.every((kind) => isRecord(value[kind]))) {
    throw new Error('В файле Discord ID нужны словари channels и roles.');
  }
  const parseIds = (kind: typeof resourceKinds[number]) => {
    const entries = Object.entries(value[kind] as Record<string, unknown>);
    return Object.fromEntries(entries.map(([name, ids]) => {
      if (name && (isDiscordId(ids) || (Array.isArray(ids) && ids.length > 0 && ids.every(isDiscordId)))) return [name, ids];
      throw new Error(`Некорректный Discord ID в ${kind}: «${name}».`);
    }));
  };
  const protectedRoles = value.protected_roles;
  if (protectedRoles !== undefined && (!Array.isArray(protectedRoles) || !protectedRoles.every(isDiscordId))) {
    throw new Error('Некорректный список protected_roles.');
  }
  return { channels: parseIds('channels'), roles: parseIds('roles'), protected_roles: protectedRoles };
}
