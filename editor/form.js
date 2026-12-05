import { isMap, isScalar, isSeq, parseDocument } from '/assets/yaml/dist/index.js';
import { addIcon } from './icons.js';

const groups = [
  ['Сервер', [
    ['guild', 'Профиль и настройки', 'server'], ['widget', 'Виджет', 'grid'],
    ['automod', 'Автомодерация', 'shield'], ['incidents', 'Инциденты', 'alert'],
  ]],
  ['Каналы и роли', [
    ['channels', 'Каналы и категории', 'hash'], ['roles', 'Роли', 'users'],
    ['virtual-roles', 'Виртуальные роли', 'layers'], ['everyone', 'Роль @everyone', 'role'],
    ['auto-role', 'Автоназначение роли', 'auto'],
  ]],
  ['Сообщество', [
    ['welcome-screen', 'Экран приветствия', 'door'], ['onboarding', 'Онбординг', 'list'],
    ['webhooks', 'Вебхуки', 'link'],
  ]],
  ['Медиа', [
    ['emojis', 'Эмодзи', 'smile'], ['stickers', 'Стикеры', 'sticker'], ['soundboard', 'Звуковая панель', 'sound'],
  ]],
  ['Файл', [['version', 'Версия формата', 'code']]],
];

const labels = {
  name: 'Название', type: 'Тип', description: 'Описание', position: 'Позиция', color: 'Цвет',
  template: 'Виртуальная роль', permissions: 'Права', allow: 'Разрешить', deny: 'Запретить',
  hoist: 'Отдельная группа участников', mentionable: 'Можно упоминать', parent: 'Родительская категория',
  topic: 'Тема', nsfw: 'Канал 18+', slowmode: 'Медленный режим', bitrate: 'Битрейт',
  'user-limit': 'Лимит участников', 'on-change': 'При изменении', tag: 'Тег',
  overwrites: 'Права в канале', static: 'Статические посты', webhook: 'Вебхук',
  content: 'Содержимое', markdown: 'Имя файла Markdown', text: 'Текст',
  icon: 'Значок', banner: 'Баннер', splash: 'Фон приглашения', discovery_splash: 'Фон Discovery',
  verification_level: 'Уровень проверки', default_message_notifications: 'Уведомления по умолчанию',
  explicit_content_filter: 'Фильтр контента', afk_timeout: 'Тайм-аут AFK', system_channel_flags: 'Флаги системных сообщений',
  premium_progress_bar_enabled: 'Показывать прогресс бустов', preferred_locale: 'Язык',
  features: 'Функции сервера', afk_channel_id: 'AFK-канал', system_channel_id: 'Системный канал',
  rules_channel_id: 'Канал правил', public_updates_channel_id: 'Канал обновлений', safety_alerts_channel_id: 'Канал предупреждений',
  enabled: 'Включено', channel: 'Канал', channels: 'Каналы', roles: 'Роли', emoji: 'Эмодзи',
  mode: 'Режим', 'default-channels': 'Каналы по умолчанию', prompts: 'Вопросы', title: 'Заголовок',
  'single-select': 'Один вариант ответа', required: 'Обязательный ответ', 'in-onboarding': 'Показывать при входе',
  options: 'Варианты ответа', trigger_type: 'Тип триггера', trigger_metadata: 'Параметры триггера',
  actions: 'Действия', keyword_filter: 'Ключевые слова', regex_patterns: 'Регулярные выражения',
  presets: 'Словари Discord', allow_list: 'Исключения', mention_total_limit: 'Лимит упоминаний',
  mention_raid_protection_enabled: 'Защита от рейдов', custom_message: 'Текст блокировки',
  duration_seconds: 'Длительность в секундах', 'exempt-channels': 'Каналы-исключения', 'exempt-roles': 'Роли-исключения',
  invites_disabled_until: 'Приглашения отключены до', dms_disabled_until: 'Личные сообщения отключены до',
  image: 'Изображение', tags: 'Ключевые слова', file: 'Файл', volume: 'Громкость',
};

const enumLabels = {
  text: 'Текстовый', voice: 'Голосовой', category: 'Категория', announcement: 'Объявления',
  stage: 'Сцена', forum: 'Форум', media: 'Медиаканал', reconfig: 'Обновить', recreate: 'Пересоздать',
  rules: 'Правила', moderation: 'Модерация', roles: 'Роли', hello: 'Приветствие',
};

const recordNames = {
  channels: ['канал', 'channel'], roles: ['роль', 'role'], 'virtual-roles': ['шаблон', 'template'],
  webhooks: ['вебхук', 'webhook'], automod: ['правило', 'rule'], emojis: ['эмодзи', 'emoji'],
  stickers: ['стикер', 'sticker'], soundboard: ['звук', 'sound'], static: ['пост', 'post'],
  overwrites: ['права роли', 'role'],
};

function element(tag, className = '', text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(text, action, glyph, className = '') {
  const node = element('button', className, text);
  node.type = 'button';
  if (glyph) addIcon(node, glyph);
  node.addEventListener('click', action);
  return node;
}

const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const schemaOptions = (schema) => schema.oneOf ?? schema.anyOf;
const allowedKey = (key, name) => (name === 'overwrites' && key === '@everyone')
  || (/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(key) && !['__proto__', 'prototype', 'constructor'].includes(key));

export function createForm(navigation, content, onChange, onError) {
  let models;
  let draft;
  let active = 'guild';
  let dirty = false;
  let opened = new Map();
  let focusTarget;
  let root = {};
  let sequence = 0;

  const dereference = (schema) => schema.$ref ? models[schema.$ref.split('/').at(-1)] : schema;
  function reference(schema) {
    return schema['x-editor-ref'] ?? schemaOptions(schema)?.map(reference).find(Boolean);
  }
  function base(schema) {
    const options = schemaOptions(schema);
    if (!options) return schema;
    const variants = options.filter((option) => option.type !== 'null');
    return variants.length === 1 ? base(variants[0]) : schema;
  }
  const nullable = (schema) => schemaOptions(schema)?.some((option) => option.type === 'null') ?? false;

  function starter(input) {
    const schema = base(dereference(input));
    if (Object.hasOwn(schema, 'const')) return schema.const;
    if (schema.enum) return schema.enum[0];
    const variants = schemaOptions(schema);
    if (variants) {
      if (reference(input) || reference(schema)) return '';
      return starter(variants.find((variant) => dereference(variant).type === 'array') ?? variants[0]);
    }
    if (schema.type === 'object') return Object.fromEntries((schema.required ?? []).map((key) => [key, starter(schema.properties[key])]));
    if (schema.type === 'array') return Array.from({ length: schema.minItems ?? 0 }, () => starter(schema.items));
    if (schema.type === 'boolean') return false;
    if (schema.type === 'integer' || schema.type === 'number') return schema.minimum ?? 0;
    return '';
  }

  function data(path, node = false) {
    return draft.getIn(path, node);
  }

  function update(action, rerender = false) {
    try {
      action();
      dirty = true;
      onChange();
      if (rerender) render();
    } catch (error) {
      onError(error.message);
    }
  }

  function set(path, value, rerender = false) {
    update(() => {
      const parent = path.length === 1 ? draft.contents : data(path.slice(0, -1), true);
      const next = value !== null && typeof value === 'object' ? draft.createNode(value) : value;
      if (isMap(parent)) parent.set(draft.createNode(path.at(-1)), next);
      else draft.setIn(path, next);
      if (!rerender) refreshRemoveAction(path);
    }, rerender);
  }

  function refreshRemoveAction(path) {
    const key = JSON.stringify(path);
    const remove = Array.from(content.querySelectorAll('[data-remove-path]')).find((item) => item.dataset.removePath === key);
    if (remove) remove.hidden = !draft.hasIn(path);
  }

  function references(kind) {
    if (!kind) return [];
    const key = ['categories', 'channels-and-tags'].includes(kind) ? 'channels' : kind;
    const entries = Object.entries(root[key] ?? {}).filter(([, value]) => kind !== 'categories' || value?.type === 'category');
    const options = entries.map(([id, value]) => ({
      value: kind === 'emojis' ? `@emoji:${id}` : id,
      label: value?.name ?? id,
    }));
    if (kind === 'channels-and-tags') {
      for (const [, value] of entries) if (value?.tag) options.push({ value: '@' + value.tag, label: value.name ?? value.tag });
    }
    return options;
  }

  function suggest(input, options) {
    if (!options.length) return;
    const list = element('datalist');
    list.id = `draft-options-${++sequence}`;
    for (const { value, label } of options) list.append(new Option(label, value));
    input.setAttribute('list', list.id);
    input.after(list);
  }

  function rowActions(target, path, schema, value, required) {
    const actions = element('div', 'field-actions');
    if (nullable(schema) && value !== null) {
      actions.append(button('Очистить', () => set(path, null, true), undefined, 'quiet'));
    }
    if (!required) {
      const remove = button('Убрать', () => update(() => draft.deleteIn(path), true), undefined, 'quiet');
      remove.dataset.removePath = JSON.stringify(path);
      remove.hidden = value === undefined;
      actions.append(remove);
    }
    if (actions.childElementCount) target.append(actions);
  }

  function details(path, caption, fill, startOpen = false) {
    const key = JSON.stringify(path);
    const details = element('details', 'entry-card');
    details.dataset.formPath = key;
    details.open = opened.get(key) ?? startOpen;
    const summary = addIcon(element('summary', '', caption), 'chevron');
    const body = element('div', 'entry-body');
    const populate = () => {
      if (details.open && !body.childElementCount) fill(body);
    };
    details.append(summary, body);
    details.addEventListener('toggle', populate);
    populate();
    return details;
  }

  function addItem(target, path, schema, map) {
    const last = path.at(-1);
    const record = recordNames[last];
    const caption = map && record ? `Добавить ${record[0]}` : 'Добавить элемент';
    target.append(button(caption, () => {
      const current = data(path, true);
      if (map) {
        const value = current.toJSON();
        const options = last === 'overwrites' ? ['@everyone', ...Object.keys(root.roles ?? {})] : [];
        const unused = options.find((key) => !Object.hasOwn(value, key));
        const prefix = record?.[1] ?? 'item';
        let index = 1;
        while (Object.hasOwn(value, `${prefix}-${index}`)) index++;
        const key = unused ?? `${prefix}-${index}`;
        focusTarget = JSON.stringify([...path, key]);
        opened.set(focusTarget, true);
        set([...path, key], starter(schema.additionalProperties), true);
      } else {
        const index = current.items.length;
        focusTarget = JSON.stringify([...path, index]);
        opened.set(focusTarget, true);
        update(() => current.add(draft.createNode(starter(schema.items))), true);
      }
    }, 'plus', 'add-entry'));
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

  function renameReferences(kind, before, after) {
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
      } else if (schemaOptions(schema)) {
        const variant = schemaOptions(schema).find((option) => matches(option, value));
        if (variant) inspect(variant, value, path);
      } else if (object(value)) {
        for (const [key, item] of Object.entries(value)) {
          const child = schema.properties?.[key] ?? schema.additionalProperties;
          if (child && typeof child === 'object') inspect(child, item, [...path, key]);
        }
        if (kind === 'roles' && path.at(-1) === 'overwrites') {
          const map = data(path, true);
          const pair = isMap(map) && map.items.find((entry) => isScalar(entry.key) && entry.key.value === before);
          if (pair && !map.has(after)) pair.key.value = after;
        }
      } else if (Array.isArray(value) && schema.items) {
        value.forEach((item, index) => inspect(schema.items, item, [...path, index]));
      }
    }
    inspect(models.Config, draft.toJS({ maxAliasCount: 0 }), []);
  }

  function keyControl(path, key, target) {
    const label = element('label', 'key-control');
    const input = element('input');
    const naming = path.at(-1) === 'overwrites';
    input.value = key;
    input.spellcheck = false;
    label.append(element('span', '', naming ? 'Ключ роли' : 'Ключ'), input);
    target.append(label);
    if (naming) suggest(input, [{ value: '@everyone', label: '@everyone' }, ...references('roles')]);
    input.addEventListener('change', () => {
      const value = input.value.trim();
      if (value === key) return;
      const map = data(path, true);
      if (!allowedKey(value, path.at(-1)) || map.has(value)) {
        input.value = key;
        onError('Ключ уже используется или содержит недопустимые символы.');
        return;
      }
      const pair = map.items.find((entry) => isScalar(entry.key) && entry.key.value === key);
      if (!pair) {
        input.value = key;
        onError('Задайте строковый ключ в режиме YAML.');
        return;
      }
      focusTarget = JSON.stringify([...path, value]);
      opened.set(focusTarget, true);
      update(() => {
        pair.key.value = value;
        if (path.length === 1) renameReferences(path[0], key, value);
      }, true);
    });
  }

  function collection(target, schema, path, value) {
    const map = schema.type === 'object';
    const current = data(path, true);
    if ((map && !isMap(current)) || (!map && !isSeq(current))) {
      target.append(element('p', 'field-hint', 'Тип значения отличается от схемы. Исправьте его в YAML или замените.'));
      target.append(button('Заменить', () => set(path, starter(schema), true)));
      return;
    }
    const items = Object.entries(value);
    if (!items.length) target.append(element('p', 'collection-empty', 'Список пуст'));
    for (const [key, item] of items) {
      const itemPath = [...path, map ? key : Number(key)];
      const title = map ? (item?.name ? `${item.name} · ${key}` : key) : item?.title ?? `Элемент ${Number(key) + 1}`;
      const itemSchema = dereference(map ? schema.additionalProperties : schema.items);
      if (!map && !object(item) && (!schemaOptions(itemSchema) || reference(itemSchema)) && itemSchema.type !== 'object') {
        const row = element('div', 'form-list-item');
        control(row, itemSchema, itemSchema, itemPath, item, `Элемент ${Number(key) + 1}`);
        row.append(button('Удалить', () => update(() => draft.deleteIn(itemPath), true), 'trash', 'quiet'));
        target.append(row);
        continue;
      }
      target.append(details(itemPath, title, (body) => {
        if (map) keyControl(path, key, body);
        control(body, itemSchema, itemSchema, itemPath, item, title);
        body.append(button('Удалить', () => update(() => draft.deleteIn(itemPath), true), 'trash', 'quiet danger'));
      }));
    }
    if (schema.maxItems === undefined || items.length < schema.maxItems) addItem(target, path, schema, map);
  }

  function variantLabel(schema, index) {
    const variant = dereference(schema);
    if (variant.properties?.type?.const !== undefined) {
      return variant.properties.type.description?.replace(/\.$/, '') ?? `Тип ${variant.properties.type.const}`;
    }
    if (variant.properties?.markdown) return 'Файл Markdown';
    if (variant.properties?.text) return 'Текст';
    if (variant.type === 'array') return 'Список';
    if (variant.type === 'string') return 'Строка';
    return variant.title ?? `Вариант ${index + 1}`;
  }

  function listChecks(target, schema, path, value, label) {
    const group = element('div', 'choice-group');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    if (schema.items.enum.length > 12) {
      const search = element('input', 'choice-search');
      search.type = 'search';
      search.placeholder = 'Найти разрешение';
      search.setAttribute('aria-label', 'Найти разрешение');
      search.addEventListener('input', () => {
        const query = search.value.toLowerCase();
        for (const option of group.children) option.hidden = !option.textContent.toLowerCase().includes(query);
      });
      target.append(search);
    }
    for (const choice of schema.items.enum) {
      const item = element('label', 'option-checkbox');
      const input = element('input');
      input.type = 'checkbox';
      input.checked = value?.includes(choice) ?? false;
      input.addEventListener('change', () => {
        const current = data(path, true);
        const index = current?.items.findIndex((entry) => entry?.value === choice) ?? -1;
        if (!current) set(path, [choice]);
        else if (input.checked && index === -1) update(() => current.add(draft.createNode(choice)));
        else if (!input.checked && index !== -1) update(() => draft.deleteIn([...path, index]));
      });
      item.append(input, document.createTextNode(enumLabels[choice] ?? choice));
      group.append(item);
    }
    target.append(group);
  }

  function inputControl(target, schema, source, path, value, label) {
    const choices = schema.enum ?? (Object.hasOwn(schema, 'const') ? [schema.const] : null);
    const number = schema.type === 'integer' || schema.type === 'number';
    const bool = schema.type === 'boolean';
    const media = schema.pattern?.startsWith('^data:');
    const multiline = ['topic', 'text', 'description'].includes(path.at(-1));
    const input = element(choices ? 'select' : multiline ? 'textarea' : 'input', 'form-input');
    input.setAttribute('aria-label', label);
    if (choices) {
      if (value === undefined) input.append(new Option('Выбрать', '', true, true));
      for (const [index, item] of choices.entries()) input.append(new Option(enumLabels[item] ?? item, String(index)));
      if (value !== undefined) input.value = String(choices.indexOf(value));
      input.addEventListener('change', () => {
        if (input.value !== '') set(path, choices[Number(input.value)], true);
      });
    } else if (bool) {
      input.type = 'checkbox';
      input.checked = value === true;
      input.indeterminate = value === undefined;
      input.addEventListener('change', () => set(path, input.checked, true));
    } else {
      if (!multiline) input.type = number ? 'number' : 'text';
      if (number) {
        if (schema.minimum !== undefined) input.min = schema.minimum;
        if (schema.maximum !== undefined) input.max = schema.maximum;
        input.step = schema.type === 'integer' ? '1' : 'any';
      } else if (schema.maxLength !== undefined) input.maxLength = schema.maxLength;
      if (multiline) input.rows = 3;
      input.spellcheck = false;
      if (value !== undefined && value !== null) input.value = value;
      input.addEventListener('input', () => {
        if (number && input.value === '') update(() => {
          draft.deleteIn(path);
          refreshRemoveAction(path);
        });
        else if (!number || Number.isFinite(input.valueAsNumber)) set(path, number ? input.valueAsNumber : input.value);
      });
    }
    target.append(input);
    if (!choices && !bool && !number && !multiline) suggest(input, references(reference(source) ?? reference(schema)));
    if (media) {
      const file = element('input', 'media-input');
      file.type = 'file';
      file.accept = schema.pattern.includes('audio') ? 'audio/mpeg,audio/ogg' : schema.pattern.includes('application')
        ? 'image/png,image/gif,application/json' : 'image/png,image/jpeg,image/gif,image/webp';
      file.setAttribute('aria-label', `Загрузить файл — ${label}`);
      file.addEventListener('change', () => {
        const asset = file.files[0];
        if (!asset) return;
        if (asset.size > 6 * 1024 * 1024) return onError('Файл в Base64 превысит лимит YAML.');
        const reader = new FileReader();
        reader.onerror = () => onError('Не удалось прочитать файл.');
        reader.onload = () => {
          if (!file.isConnected || file.closest('[hidden]')) return;
          if (!new RegExp(schema.pattern).test(reader.result)) return onError('Формат файла не поддерживается.');
          set(path, reader.result, true);
        };
        reader.readAsDataURL(asset);
      });
      target.append(file);
    }
  }

  function control(target, input, source, path, value, label) {
    const schema = base(dereference(input));
    const variants = schemaOptions(schema);
    if (variants && (reference(source) ?? reference(schema))) {
      inputControl(target, { type: 'string' }, source, path, value, label);
    } else if (variants) {
      const index = variants.findIndex((variant) => matches(variant, value));
      const initial = variants.findIndex((variant) => dereference(variant).type === 'array');
      const activeIndex = index >= 0 ? index : Math.max(initial, 0);
      const select = element('select', 'variant-select');
      select.setAttribute('aria-label', `Формат — ${label}`);
      variants.forEach((variant, index) => select.add(new Option(variantLabel(variant, index), String(index))));
      select.value = String(activeIndex);
      select.addEventListener('change', () => set(path, starter(variants[Number(select.value)]), true));
      target.append(select);
      control(target, variants[activeIndex], variants[activeIndex], path, value, label);
    } else if (schema.type === 'object' && schema.properties) {
      const fields = element('div', 'form-fields');
      for (const [key, property] of Object.entries(schema.properties)) {
        fields.append(field(property, [...path, key], value?.[key], labels[key] ?? key, schema.required?.includes(key)));
      }
      target.append(fields);
    } else if (schema.type === 'array' && schema.items?.enum && (value === undefined || Array.isArray(value))) {
      listChecks(target, schema, path, value, label);
    } else if (schema.type === 'array' || schema.type === 'object') {
      collection(target, schema, path, value);
    } else {
      inputControl(target, schema, source, path, value, label);
    }
  }

  function field(input, path, value, label, required) {
    const schema = base(dereference(input));
    const variants = schemaOptions(schema);
    const structured = schema.type === 'object' || (schema.type === 'array' && !schema.items.enum)
      || (variants && !reference(input) && variants.every((variant) => dereference(variant).type === 'object'));
    const heading = element('div', 'field-title', label);
    const wrapper = element('div', structured ? 'form-field wide' : 'form-field');
    if (required) heading.append(element('span', 'required-mark', ' *'));
    wrapper.append(heading);
    const reset = () => set(path, starter(input), true);
    if (input.description) {
      const help = element('details', 'field-help');
      help.append(element('summary', '', 'Что это?'), element('p', '', input.description));
      wrapper.append(help);
    }
    if (value === null) {
      wrapper.append(element('span', 'null-label', 'Значение очищено'), button('Задать', reset, 'plus', 'quiet'));
    } else if (structured && value === undefined) {
      wrapper.append(button('Настроить', reset, 'plus', 'quiet'));
    } else if (schema.type === 'object' && schema.properties && !object(value)
      || (!structured && value !== undefined && !matches(schema, value))) {
      wrapper.append(element('p', 'field-hint', 'Тип значения отличается от схемы.'), button('Заменить', reset));
    } else if (structured) {
      wrapper.append(details(path, 'Настройки', (body) => control(body, input, input, path, value, label)));
    } else {
      control(wrapper, input, input, path, value, label);
    }
    rowActions(wrapper, path, input, value, required);
    return wrapper;
  }

  function render() {
    if (!draft || !models) return;
    for (const detail of content.querySelectorAll('details[data-form-path]')) opened.set(detail.dataset.formPath, detail.open);
    root = draft.toJS({ maxAliasCount: 0 }) ?? {};
    const properties = models.Config.properties;
    if (!Object.hasOwn(properties, active)) active = 'version';
    const sections = groups.flatMap(([, sections]) => sections);
    const section = sections.find(([key]) => key === active) ?? [active, active, 'grid'];
    const extra = Object.keys(properties).filter((key) => !sections.some(([id]) => id === key));
    const menu = extra.length ? [...groups, ['Другие настройки', extra.map((key) => [key, key, 'grid'])]] : groups;
    navigation.replaceChildren();
    for (const [heading, entries] of menu) {
      const group = element('div', 'navigation-group');
      group.append(element('h3', '', heading));
      for (const [key, label, glyph] of entries) {
        if (!Object.hasOwn(properties, key)) continue;
        const item = button(label, () => {
          active = key;
          render();
          content.scrollTop = 0;
          navigation.querySelector('[aria-current="true"]')?.focus();
        }, glyph, 'navigation-item');
        item.dataset.section = key;
        if (key === active) item.setAttribute('aria-current', 'true');
        group.append(item);
      }
      navigation.append(group);
    }
    const schema = properties[active];
    const value = Object.hasOwn(root, active) ? root[active] : undefined;
    const heading = element('div', 'category-heading');
    const chip = element('span', 'category-icon');
    addIcon(chip, section[2]);
    heading.append(chip, element('h2', '', section[1]));
    content.replaceChildren(heading);
    const body = element('div', 'category-body');
    content.append(body);
    if (value === undefined && active !== 'version') {
      body.classList.add('category-empty');
      body.append(element('p', '', 'Раздел пока не добавлен'));
      body.append(button('Добавить раздел', () => {
        const value = dereference(schema).additionalProperties ? {} : starter(schema);
        set([active], value, true);
      }, 'plus', 'primary'));
    } else {
      if (value === null) {
        body.append(element('p', '', 'Значение очищено'), button('Задать', () => set([active], starter(schema), true), 'plus'));
      } else if (value !== undefined && (schema.type === 'object' ? !object(value) : !matches(schema, value))) {
        body.append(element('p', '', 'Тип значения отличается от схемы.'),
          button('Заменить', () => set([active], starter(schema), true)));
      } else {
        control(body, schema, schema, [active], value, section[1]);
      }
      rowActions(body, [active], schema, value, active === 'version');
    }
    if (focusTarget) {
      const card = Array.from(content.querySelectorAll('details[data-form-path]')).find((item) => item.dataset.formPath === focusTarget);
      card?.querySelector('summary')?.focus();
      focusTarget = undefined;
    }
  }

  return {
    load(text, nextModels) {
      const parsed = parseDocument(text, { version: '1.2', schema: 'core' });
      if (parsed.errors.length) throw parsed.errors[0];
      if (!isMap(parsed.contents)) throw new Error('В начале YAML должен быть объект с параметрами конфигурации.');
      parsed.toJS({ maxAliasCount: 0 });
      models = nextModels;
      draft = parsed;
      opened = new Map();
      dirty = false;
      render();
    },
    serialize() {
      return dirty ? draft.toString({ lineWidth: 0 }) : undefined;
    },
  };
}
