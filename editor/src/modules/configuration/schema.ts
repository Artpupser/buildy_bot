import type { Models, Schema } from '../../core/types';

export type Path = (string | number)[];
export type ConfigObject = Record<string, unknown>;

export function record(value: unknown): ConfigObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as ConfigObject : {};
}

export function resolve(models: Models, schema: Schema): Schema {
  const ref = schema.$ref?.split('/').at(-1);
  return ref ? models[ref] ?? schema : schema;
}

export function alternatives(models: Models, schema: Schema) {
  return (schema.anyOf ?? schema.oneOf ?? []).map((option) => resolve(models, option));
}

export function startValue(models: Models, input: Schema): unknown {
  const schema = resolve(models, input);
  if (schema.default !== undefined) return schema.default;
  if (schema.const !== undefined) return schema.const;
  if (schema.enum) return schema.enum[0];
  const first = alternatives(models, schema).find((option) => option.type !== 'null');
  if (first) return startValue(models, first);
  if (schema.type === 'array') return [];
  if (schema.type === 'object') return Object.fromEntries((schema.required ?? []).flatMap((key) => {
    const field = schema.properties?.[key];
    return field ? [[key, startValue(models, field)]] : [];
  }));
  if (schema.type === 'boolean') return false;
  if (schema.type === 'number' || schema.type === 'integer') return schema.minimum ?? 0;
  if (schema.type === 'null') return null;
  return '';
}

export function matches(schema: Schema, value: unknown): boolean {
  if (schema.const !== undefined) return value === schema.const;
  if (schema.enum) return schema.enum.some((item) => item === value);
  if (schema.type === 'integer') return typeof value === 'number' && Number.isInteger(value);
  if (schema.type === 'null') return value === null;
  if (schema.type === 'array') return Array.isArray(value);
  if (schema.type === 'object') {
    const object = record(value);
    return value !== null && typeof value === 'object' && !Array.isArray(value) &&
      (schema.required ?? []).every((key) => Object.hasOwn(object, key) &&
        (!schema.properties?.[key] || matches(schema.properties[key], object[key])));
  }
  return !schema.type || typeof value === schema.type;
}

export function referenceChoices(schema: Schema, root: ConfigObject) {
  const ref = schema['x-editor-ref'];
  if (!ref) return [];
  const kind = ['categories', 'channels-and-tags', 'text-channels'].includes(ref) ? 'channels' : ref;
  const types = ref === 'categories' ? ['category'] : schema['x-editor-channel-types'];
  return Object.entries(record(root[kind])).flatMap(([key, spec]) => {
    const { name, type, tag } = record(spec);
    if (types && (typeof type !== 'string' || !types.includes(type))) return [];
    const label = typeof name === 'string' ? name : key;
    return [
      { value: key, label: label === key ? key : `${label} · ${key}` },
      ...(ref === 'channels-and-tags' && typeof tag === 'string' ? [{ value: `@${tag}`, label: `@${tag} · ${label}` }] : []),
    ];
  });
}
