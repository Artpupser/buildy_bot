import { isMap, isScalar, parseDocument } from '/assets/yaml/dist/index.js';
import { rewriteServerEmoji } from '/assets/inline-emoji.js';
import { object, schemaOptions } from './form-schema.js';

const allowedKey = (key, name) => (name === 'overwrites' && key === '@everyone')
  || (/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(key) && !['__proto__', 'prototype', 'constructor'].includes(key));

export function openDocument(text) {
  const draft = parseDocument(text, { version: '1.2', schema: 'core' });
  if (draft.errors.length) throw draft.errors[0];
  if (!isMap(draft.contents)) throw new Error('В начале YAML должен быть объект с параметрами конфигурации.');
  draft.toJS({ maxAliasCount: 0 });
  return draft;
}

export function writeValue(draft, path, value) {
  const parent = path.length === 1 ? draft.contents : draft.getIn(path.slice(0, -1), true);
  const next = value !== null && typeof value === 'object' ? draft.createNode(value) : value;
  if (isMap(parent)) parent.set(draft.createNode(path.at(-1)), next);
  else draft.setIn(path, next);
}

export function renameRecord(draft, models, schemaTools, path, from, to) {
  const map = draft.getIn(path, true);
  if (!allowedKey(to, path.at(-1)) || map.has(to)) {
    throw new Error('Ключ уже используется или содержит недопустимые символы.');
  }
  const pair = map.items.find((entry) => isScalar(entry.key) && entry.key.value === from);
  if (!pair) throw new Error('Задайте строковый ключ в режиме YAML.');
  pair.key.value = to;
  if (path.length === 1) renameReferences(draft, models, schemaTools, path[0], from, to);
}

function renameReferences(draft, models, schemaTools, kind, before, after) {
  const { dereference, base, reference, matches } = schemaTools;
  const compatible = {
    channels: ['channels-and-tags', 'categories'],
    roles: ['roles'], 'virtual-roles': ['virtual-roles'], webhooks: ['webhooks'], emojis: ['emojis'],
  };
  if (!compatible[kind]) return;
  const source = kind === 'emojis' ? `@emoji:${before}` : before;
  const replacement = kind === 'emojis' ? `@emoji:${after}` : after;
  function inspect(input, value, path) {
    const schema = base(dereference(input));
    if (value === source && compatible[kind].includes(reference(input) ?? reference(schema))) {
      draft.setIn(path, replacement);
    } else if (kind === 'emojis' && (input['x-editor-inline-emoji'] || schema['x-editor-inline-emoji']) && typeof value === 'string') {
      const next = rewriteServerEmoji(value, (key) => `{{emoji:${key === before ? after : key}}}`);
      if (next !== value) draft.setIn(path, next);
    } else if (schemaOptions(schema)) {
      const variant = schemaOptions(schema).find((option) => matches(option, value));
      if (variant) inspect(variant, value, path);
    } else if (object(value)) {
      for (const [key, item] of Object.entries(value)) {
        const child = schema.properties?.[key] ?? schema.additionalProperties;
        if (child && typeof child === 'object') inspect(child, item, [...path, key]);
      }
      if (kind === 'roles' && path.at(-1) === 'overwrites') {
        const map = draft.getIn(path, true);
        const pair = isMap(map) && map.items.find((entry) => isScalar(entry.key) && entry.key.value === before);
        if (pair && !map.has(after)) pair.key.value = after;
      }
    } else if (Array.isArray(value) && schema.items) {
      value.forEach((item, index) => inspect(schema.items, item, [...path, index]));
    }
  }
  inspect(models.Config, draft.toJS({ maxAliasCount: 0 }), []);
}
