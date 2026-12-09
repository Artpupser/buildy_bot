import { parse as parseKdl, stringify as stringifyKdl } from '@bgotink/kdl/json';
import { decode as decodeToon, encode as encodeToon } from '@toon-format/toon';
import { TomlDate, parse as parseToml, stringify as stringifyToml } from 'smol-toml';
import { parseDocument, stringify } from 'yaml';
import { configFileExtensions, configFormats } from '../../shared/constants/config-formats.js';
import type { ConfigFormat } from '../../shared/constants/config-formats.js';
import { fileLimit } from '../../shared/constants/limits.js';
import { validateConfigValue } from './config.validator.js';
import type { Config } from './schemas/config.schema.js';

export { configFormats };
export type { ConfigFormat };
export const configMime = {
  yml: 'application/yaml', json: 'application/json', toml: 'application/toml',
  toon: 'text/toon', kdl: 'application/kdl', zip: 'application/zip',
};
const nullPathsKey = '_builder_nulls';

export function configExtension(name: string): ConfigFormat | 'zip' {
  const extension = name.split('.').at(-1)?.toLowerCase();
  if (extension === 'yaml') return 'yml';
  if (extension === 'zip') return 'zip';
  const format = configFormats.find((value) => value === extension);
  if (format) return format;
  throw new Error(`Поддерживаются файлы ${configFileExtensions.map((value) => `.${value}`).join(', ')}.`);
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

function prepareToml(config: Config) {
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

function parseValue(source: string, format: ConfigFormat): unknown {
  switch (format) {
    case 'json': return JSON.parse(source);
    case 'toon': return decodeToon(source);
    case 'kdl': return parseKdl(source);
    case 'toml':
      return JSON.parse(JSON.stringify(restoreTomlNulls(parseToml(source)), (_key, item: unknown) =>
        item instanceof TomlDate ? item.toISOString() : item));
    case 'yml': {
      const document = parseDocument(source, { version: '1.2', schema: 'core' });
      if (document.errors.length) throw new Error(document.errors[0]?.message);
      return document.toJS({ maxAliasCount: 0 });
    }
  }
}

export function parseConfig(source: string, format: ConfigFormat = 'yml'): Config {
  if (Buffer.byteLength(source) > fileLimit) throw new Error('Конфигурация превышает 8 МиБ.');
  return validateConfigValue(parseValue(source, format));
}

function serializeValue(config: Config, format: ConfigFormat, compact: boolean): string {
  switch (format) {
    case 'json': return JSON.stringify(config, null, compact ? undefined : 2);
    case 'toml': return stringifyToml(prepareToml(config));
    case 'toon': return encodeToon(JSON.parse(JSON.stringify(config)));
    case 'kdl': return stringifyKdl(config, { indentation: compact ? 0 : 2 });
    case 'yml': return stringify(config, { lineWidth: 0, collectionStyle: compact ? 'flow' : 'any', flowCollectionPadding: !compact });
  }
}

export function serializeConfig(config: Config, format: ConfigFormat = 'yml', compact = false): Buffer {
  const content = serializeValue(config, format, compact);
  const result = Buffer.from(content);
  if (result.length > fileLimit) throw new Error('Экспорт превышает 8 МиБ. Исключите медиа или выберите компактный формат.');
  return result;
}
