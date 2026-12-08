export const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
export const schemaOptions = (schema) => schema.oneOf ?? schema.anyOf;

export function createSchema(models) {
  function dereference(schema) {
    return schema.$ref ? models[schema.$ref.split('/').at(-1)] : schema;
  }

  function reference(schema) {
    const current = dereference(schema);
    return current['x-editor-ref'] ?? schemaOptions(current)?.map(reference).find(Boolean);
  }

  function base(schema) {
    const options = schemaOptions(schema);
    const variants = options?.filter((option) => option.type !== 'null');
    return variants?.length === 1 ? base(variants[0]) : schema;
  }

  function starter(input, settings = {}) {
    const schema = base(dereference(input));
    if (Object.hasOwn(schema, 'const')) return schema.const;
    const inferred = settings.referenceDefault?.(input);
    if (inferred !== undefined) return inferred;
    if (schema.enum) return schema.enum[0];
    const variants = schemaOptions(schema);
    if (variants) {
      if (reference(input)) return '';
      return starter(variants.find((variant) => dereference(variant).type === 'array') ?? variants[0], settings);
    }
    if (schema.type === 'object') {
      if (settings.exampleRecords && schema.additionalProperties?.$ref) {
        return { example: starter(schema.additionalProperties, settings) };
      }
      return Object.fromEntries((schema.required ?? []).map((key) => [key, starter(schema.properties[key], settings)]));
    }
    if (schema.type === 'array') return Array.from({ length: schema.minItems ?? 0 }, () => starter(schema.items, settings));
    if (schema.type === 'boolean') return false;
    if (schema.type === 'integer' || schema.type === 'number') return schema.minimum ?? 0;
    return '';
  }

  function matches(input, value) {
    const schema = dereference(input);
    if (Object.hasOwn(schema, 'const')) return schema.const === value;
    if (schema.enum) return schema.enum.includes(value);
    if (schemaOptions(schema)) return schemaOptions(schema).some((option) => matches(option, value));
    if (schema.type === 'object') {
      return object(value) && (schema.required ?? []).every((key) => Object.hasOwn(value, key) && matches(schema.properties[key], value[key]));
    }
    if (schema.type === 'null') return value === null;
    if (schema.type === 'array') return Array.isArray(value);
    if (schema.type === 'integer') return typeof value === 'number';
    return typeof value === schema.type;
  }

  return { dereference, reference, base, starter, matches };
}

export function nextKey(entries, prefix) {
  if (!Object.hasOwn(entries, prefix)) return prefix;
  let index = 2;
  while (Object.hasOwn(entries, `${prefix}-${index}`)) index++;
  return `${prefix}-${index}`;
}

export function referenceChoices(root, kind, { types, channel, tags = true } = {}) {
  const section = ['categories', 'channels-and-tags'].includes(kind) ? 'channels' : kind;
  const resolveTag = (key) => typeof key === 'string' && key.startsWith('@')
    ? Object.entries(root.channels ?? {}).find(([, item]) => '@' + item?.tag === key)?.[0]
    : key;
  return Object.entries(root[section] ?? {}).flatMap(([key, entry]) => {
    if (kind === 'categories' && entry?.type !== 'category') return [];
    if (types && !types.includes(entry?.type)) return [];
    if (kind === 'webhooks' && channel && resolveTag(entry?.channel) !== channel) return [];
    const label = entry?.name?.trim?.() || key;
    const value = kind === 'emojis' ? `@emoji:${key}` : key;
    const normal = { value, label, detail: label === value ? '' : value };
    return kind === 'channels-and-tags' && tags && entry?.tag
      ? [normal, { value: '@' + entry.tag, label: `${label} · @${entry.tag}`, detail: 'По тегу' }]
      : [normal];
  });
}
