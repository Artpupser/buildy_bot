import { parse as parseKdl, stringify as stringifyKdl } from '@bgotink/kdl/json';
import { decode as decodeToon, encode as encodeToon } from '@toon-format/toon';
import { TomlDate, parse as parseToml, stringify as stringifyToml } from 'smol-toml';
import { parseDocument, stringify } from 'yaml';
import type { ConfigFormat } from '../constants/config-formats.js';

const nullPathsKey = '_builder_nulls';

export function parseConfigYaml(source: string) {
  const document = parseDocument(source, { version: '1.2', schema: 'core' });
  if (document.errors.length) throw new Error(document.errors[0]?.message);
  return document;
}

function restoreTomlNulls(value: Record<string, unknown>) {
  if (!Object.hasOwn(value, nullPathsKey)) return value;
  const paths = value[nullPathsKey];
  delete value[nullPathsKey];
  if (!Array.isArray(paths)) throw new Error('Некорректный список пустых значений TOML.');
  for (const encoded of paths) {
    const path: unknown = typeof encoded === 'string' ? JSON.parse(encoded) : null;
    if (!Array.isArray(path) || !path.length || path.some((part) => typeof part !== 'string')) {
      throw new Error('Некорректный путь пустого значения TOML.');
    }
    let item: unknown = value;
    for (const [index, part] of path.entries()) {
      if (!item || typeof item !== 'object' || !Object.hasOwn(item, part)) throw new Error('Не найдено пустое значение TOML.');
      if (index === path.length - 1) Reflect.set(item, part, null);
      else item = Reflect.get(item, part);
    }
  }
  return value;
}

function prepareToml(config: object) {
  const paths: string[] = [];
  function visit(value: unknown, path: string[]): unknown {
    if (value === null) {
      paths.push(JSON.stringify(path));
      return {};
    }
    if (Array.isArray(value)) return value.map((item, index) => visit(item, [...path, String(index)]));
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(Object.entries(value).flatMap(([key, item]) =>
      item === undefined ? [] : [[key, visit(item, [...path, key])]]));
  }
  const normalized = visit(config, []) as Record<string, unknown>;
  return paths.length ? { [nullPathsKey]: paths, ...normalized } : normalized;
}

export function parseConfigValue(source: string, format: ConfigFormat): unknown {
  switch (format) {
    case 'json': return JSON.parse(source);
    case 'toon': return decodeToon(source);
    case 'kdl': return parseKdl(source);
    case 'toml':
      return JSON.parse(JSON.stringify(restoreTomlNulls(parseToml(source)), (_key, item: unknown) =>
        item instanceof TomlDate ? item.toISOString() : item));
    case 'yml': return parseConfigYaml(source).toJS({ maxAliasCount: 0 });
  }
}

export function serializeConfigValue(config: object, format: ConfigFormat, compact = false): string {
  switch (format) {
    case 'json': return JSON.stringify(config, null, compact ? undefined : 2);
    case 'toml': return stringifyToml(prepareToml(config));
    case 'toon': return encodeToon(JSON.parse(JSON.stringify(config)));
    case 'kdl': return stringifyKdl(config, { indentation: compact ? 0 : 2 });
    case 'yml': return stringify(config, { lineWidth: 0, collectionStyle: compact ? 'flow' : 'any', flowCollectionPadding: !compact });
  }
}
