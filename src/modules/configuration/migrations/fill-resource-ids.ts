import { isMap } from 'yaml';
import { parseConfigYaml } from '../../../shared/utils/config-codec.js';
import { createRoleResolver } from '../../resources/roles/role-resolver.js';
import { isRecord, readResourceIds } from './resource-id-map.js';

function entries(value: unknown): [string, Record<string, unknown>][] {
  return isRecord(value) ? Object.entries(value).flatMap(([key, item]) => isRecord(item) ? [[key, item]] : []) : [];
}

function text(value: unknown) {
  return typeof value === 'string' ? value : undefined;
}

function count(values: Iterable<string>) {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}

export function fillResourceIds(yaml: string, toon: string) {
  const source = readResourceIds(toon);
  const doc = parseConfigYaml(yaml);
  if (!isMap(doc.contents)) throw new Error('Сначала откройте конфигурацию Builder.');
  const config: unknown = doc.toJS({ maxAliasCount: 0 });
  if (!isRecord(config)) throw new Error('Конфигурация должна содержать словарь настроек.');

  const resolver = createRoleResolver(Object.fromEntries(entries(config['virtual-roles']).map(([key, role]) =>
    [key, { name: text(role.name), template: text(role.template) }])));
  const migrations = isRecord(config.migrations) ? config.migrations : {};
  const stats = { assigned: 0, existing: 0, missing: 0, ambiguous: 0, protected: 0 };

  for (const kind of ['channels', 'roles'] as const) {
    const dictionary = source[kind];
    const protectedIds = new Set(kind === 'roles' ? source.protected_roles : []);
    const legacy = isRecord(migrations[kind]) ? migrations[kind] : {};
    const resources = entries(config[kind]).map(([key, item]) => ({
      key, id: item.id ?? (Object.hasOwn(legacy, key) ? legacy[key] : undefined),
      name: text(item.name) ?? (kind === 'roles' && typeof item.template === 'string' ? resolver.template(item.template).name : undefined),
    }));
    const used = new Set(resources.flatMap(({ id }) => typeof id === 'string' ? [id] : []));
    const names = count(resources.flatMap(({ name }) => name ? [name] : []));
    const targets = count(Object.values(dictionary).flat());

    for (const { key, id, name } of resources) {
      if (id !== undefined) { stats.existing++; continue; }
      if (!name || !Object.hasOwn(dictionary, name)) { stats.missing++; continue; }
      const match = dictionary[name];
      const target = Array.isArray(match) && match.length === 1 ? match[0] : match;
      if (typeof target !== 'string' || names.get(name) !== 1 || targets.get(target) !== 1 || used.has(target)) {
        stats.ambiguous++;
        continue;
      }
      if (protectedIds.has(target) || (kind === 'roles' && name === '@everyone')) {
        stats.protected++;
        continue;
      }
      doc.setIn([kind, key, 'id'], target);
      stats.assigned++;
    }
  }

  return { yaml: stats.assigned ? doc.toString({ lineWidth: 0 }) : yaml, stats };
}
