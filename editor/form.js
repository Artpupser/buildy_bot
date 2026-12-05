import { isMap, isScalar, isSeq, parseDocument } from '/assets/yaml/dist/index.js';
import { addIcon } from './icons.js';
import { groups, labels, recordNames, choiceLabel, channelTemplates, newRecordNames } from './form-layout.js';
import { button, element, singleChoice, checkboxMenu } from './form-controls.js';
import { createSchema, object, schemaOptions, referenceChoices, nextKey } from './form-schema.js';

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
  let schemaTools;
  const openMenus = new Map();

  const dereference = (schema) => schemaTools.dereference(schema);
  const reference = (schema) => schemaTools.reference(schema);
  const base = (schema) => schemaTools.base(schema);
  const starter = (schema) => schemaTools.starter(schema, {
    referenceDefault: (field) => {
      const kind = reference(field);
      if (!kind || kind === 'emojis' || kind === 'webhooks') return undefined;
      const options = referenceChoices(root, kind, { types: field['x-editor-channel-types'], tags: false });
      return options.length === 1 ? options[0].value : undefined;
    },
  });
  const matches = (schema, value) => schemaTools.matches(schema, value);
  const nullable = (schema) => schemaOptions(schema)?.some((option) => option.type === 'null') ?? false;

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

  function write(path, value) {
    const parent = path.length === 1 ? draft.contents : data(path.slice(0, -1), true);
    const next = value !== null && typeof value === 'object' ? draft.createNode(value) : value;
    if (isMap(parent)) parent.set(draft.createNode(path.at(-1)), next);
    else draft.setIn(path, next);
  }

  function set(path, value, rerender = false) {
    update(() => {
      write(path, value);
      if (!rerender) refreshRemoveAction(path);
    }, rerender);
  }

  function chooseItem(path, key) {
    focusTarget = JSON.stringify([...path, key]);
    opened.set(focusTarget, true);
  }

  function navigate(section) {
    active = section;
    render();
    content.scrollTop = 0;
    navigation.querySelector('[aria-current="true"]')?.focus();
  }

  function refreshRemoveAction(path) {
    const key = JSON.stringify(path);
    const remove = Array.from(content.querySelectorAll('[data-remove-path]')).find((item) => item.dataset.removePath === key);
    if (remove) remove.hidden = !draft.hasIn(path);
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

  function addRecord(path, schema, template) {
    const last = path.at(-1);
    const entries = data(path, true)?.toJSON() ?? {};
    const key = nextKey(entries, template?.[2] ?? recordNames[last]?.[1] ?? 'item');
    const value = starter(schema.additionalProperties);
    if (template) Object.assign(value, { type: template[0], name: template[3] });
    else if (newRecordNames[last] && Object.hasOwn(value, 'name')) value.name = newRecordNames[last];
    if (value.name && last !== 'webhooks') {
      const usedNames = new Set(Object.values(entries).map((entry) => entry?.name));
      const name = value.name;
      const separator = template && ['text', 'announcement', 'forum', 'media'].includes(template[0]) ? '-' : ' ';
      let suffix = 2;
      while (usedNames.has(value.name)) value.name = `${name}${separator}${suffix++}`;
    }
    if (last === 'emojis') value.name = key.replaceAll('-', '_');
    if (last === 'webhooks') value.channel = referenceChoices(root, 'channels-and-tags', {
      types: dereference(schema.additionalProperties).properties.channel['x-editor-channel-types'],
    })[0]?.value ?? '';
    chooseItem(path, key);
    update(() => {
      if (!draft.hasIn(path)) write(path, {});
      if (last === 'static') {
        const channel = path[1];
        const existing = referenceChoices(root, 'webhooks', { channel })[0]?.value;
        const webhook = existing ?? nextKey(root.webhooks ?? {}, `${channel.slice(0, 52)}-posts`);
        if (!existing) {
          if (!draft.has('webhooks')) write(['webhooks'], {});
          write(['webhooks', webhook], { name: 'Публикации', channel });
        }
        value.webhook = webhook;
      }
      write([...path, key], value);
    }, true);
  }

  function addItem(target, path, schema, map) {
    const last = path.at(-1);
    if (map && last === 'overwrites') return;
    if (map && last === 'channels') {
      const row = element('div', 'creation-bar');
      const select = singleChoice('Тип нового канала', channelTemplates.map(([value, label]) => ({ value, label })), 'text', () => {});
      row.append(select, button('Добавить канал', () => {
        const template = channelTemplates.find(([type]) => type === select.value);
        if (template) addRecord(path, schema, template);
      }, 'plus', 'add-entry'));
      target.append(row);
      return;
    }
    const record = recordNames[last];
    target.append(button(map && record ? `Добавить ${record[0]}` : 'Добавить элемент', () => {
      if (map) addRecord(path, schema);
      else {
        const current = data(path, true);
        chooseItem(path, current.items.length);
        update(() => current.add(draft.createNode(starter(schema.items))), true);
      }
    }, 'plus', 'add-entry'));
  }

  function overwriteMenu(target, schema, path, value) {
    const options = [{ value: '@everyone', label: '@everyone' }, ...referenceChoices(root, 'roles')];
    const menuKey = JSON.stringify(path);
    target.append(checkboxMenu('Роли для прав канала', options, Object.keys(value ?? {}), (key, checked) => {
      openMenus.set(menuKey, key);
      if (checked) {
        opened.set(menuKey, true);
        chooseItem(path, key);
        update(() => {
          if (!draft.hasIn(path)) write(path, {});
          write([...path, key], starter(schema.additionalProperties));
        }, true);
      } else {
        update(() => draft.deleteIn([...path, key]), true);
      }
    }, {
      open: openMenus.has(menuKey), focus: openMenus.get(menuKey),
      onToggle: (open) => {
        if (open && !openMenus.has(menuKey)) openMenus.set(menuKey, undefined);
        if (!open) openMenus.delete(menuKey);
      },
    }));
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
    if (path.at(-1) === 'overwrites') return;
    input.value = key;
    input.spellcheck = false;
    label.append(element('span', '', 'Ключ YAML'), input);
    const advanced = element('details', 'entry-key');
    advanced.append(element('summary', '', 'Ключ YAML'), label);
    target.append(advanced);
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
    if (path.at(-1) === 'overwrites') overwriteMenu(target, schema, path, value);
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
        if (path.at(-1) !== 'overwrites') {
          body.append(button('Удалить', () => update(() => draft.deleteIn(itemPath), true), 'trash', 'quiet danger'));
        }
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
      item.append(input, document.createTextNode(choiceLabel(path.at(-1), choice)));
      group.append(item);
    }
    target.append(group);
  }

  function inputControl(target, schema, path, value, label) {
    const choices = schema.enum ?? (Object.hasOwn(schema, 'const') ? [schema.const] : null);
    const number = schema.type === 'integer' || schema.type === 'number';
    const bool = schema.type === 'boolean';
    const media = schema.pattern?.startsWith('^data:');
    const multiline = ['topic', 'text', 'description'].includes(path.at(-1));
    const color = path.at(-1) === 'color';
    const dateTime = schema.format === 'date-time';
    const input = element(choices ? 'select' : multiline ? 'textarea' : 'input', 'form-input');
    input.setAttribute('aria-label', label);
    if (choices) {
      if (value === undefined) input.append(new Option('Выбрать', '', true, true));
      for (const [index, item] of choices.entries()) input.append(new Option(choiceLabel(path.at(-1), item), String(index)));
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
      if (!multiline) {
        if (number) input.type = 'number';
        else if (color) input.type = 'color';
        else if (dateTime) input.type = 'datetime-local';
        else input.type = 'text';
      }
      if (number) {
        if (schema.minimum !== undefined) input.min = schema.minimum;
        if (schema.maximum !== undefined) input.max = schema.maximum;
        input.step = schema.type === 'integer' ? '1' : 'any';
      } else if (schema.maxLength !== undefined) input.maxLength = schema.maxLength;
      if (multiline) input.rows = 3;
      input.spellcheck = false;
      if (dateTime && value) {
        const date = new Date(value);
        if (Number.isFinite(date.getTime())) {
          const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
          input.value = local.toISOString().slice(0, 16);
        }
      } else if (value !== undefined && value !== null) input.value = value;
      input.addEventListener(dateTime ? 'change' : 'input', () => {
        if ((number || dateTime) && input.value === '') update(() => {
          draft.deleteIn(path);
          refreshRemoveAction(path);
        });
        else if (dateTime) {
          const date = new Date(input.value);
          if (Number.isFinite(date.getTime())) set(path, date.toISOString());
        } else if (!number || Number.isFinite(input.valueAsNumber)) set(path, number ? input.valueAsNumber : input.value);
      });
    }
    target.append(input);
    if (path.at(-1) === 'markdown') {
      const file = element('input', 'media-input');
      file.type = 'file';
      file.accept = '.md,text/markdown';
      file.setAttribute('aria-label', 'Выбрать файл Markdown');
      file.addEventListener('change', () => {
        const name = file.files[0]?.name;
        if (name?.toLowerCase().endsWith('.md')) set(path, name, true);
        else if (name) onError('Выберите файл .md.');
      });
      target.append(file);
    }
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

  function referenceControl(target, input, path, value, label, array = false) {
    const item = array ? input.items : input;
    const kind = reference(item);
    const channel = kind === 'webhooks' && path[0] === 'channels' ? path[1] : undefined;
    const options = referenceChoices(root, kind, {
      types: item['x-editor-channel-types'], channel,
      tags: !array,
    });
    if (array && Array.isArray(value) && kind === 'channels-and-tags') {
      const existingTags = referenceChoices(root, kind, { types: item['x-editor-channel-types'] })
        .filter((option) => option.value.startsWith('@') && value.includes(option.value));
      options.push(...existingTags);
    }
    if (kind === 'emojis') {
      options.push(...['✅', '👋', '📌', '⭐', '🎉', '📢', '💬', '📚'].map((value) => ({ value, label: value })));
      options.push({ value: '__custom__', label: 'Другой эмодзи' });
      const custom = value && !value.startsWith('@emoji:') && !options.some((option) => option.value === value);
      const entry = element('input');
      entry.setAttribute('aria-label', `Другой эмодзи — ${label}`);
      entry.placeholder = 'Вставьте эмодзи';
      entry.hidden = !custom;
      entry.value = custom ? value : '';
      entry.addEventListener('input', () => {
        if (entry.value) set(path, entry.value);
      });
      target.append(singleChoice(label, options, custom ? '__custom__' : value, (key) => {
        if (key === '__custom__') {
          entry.hidden = false;
          entry.focus();
        } else if (key) set(path, key, true);
        else update(() => draft.deleteIn(path), true);
      }), entry);
      return;
    }
    if (array) {
      const selected = Array.isArray(value) ? value.filter((key) => typeof key === 'string') : [];
      target.append(checkboxMenu(label, options, selected, (key, checked) => {
        const arrayNode = data(path, true);
        if (!arrayNode) set(path, [key]);
        else if (checked) update(() => arrayNode.add(draft.createNode(key)));
        else update(() => {
          for (let index = arrayNode.items.length - 1; index >= 0; index--) {
            if (arrayNode.items[index]?.value === key) arrayNode.delete(index);
          }
        });
      }, { maximum: input.maxItems }));
    } else {
      target.append(singleChoice(label, options, value, (key) => {
        if (key) set(path, key, true);
        else update(() => draft.deleteIn(path), true);
      }, { placeholder: options.length ? 'Выбрать' : 'Нет объектов для выбора' }));
    }
    if (!options.length) {
      const section = ['categories', 'channels-and-tags'].includes(kind) ? 'channels' : kind;
      const title = groups.flatMap(([, entries]) => entries).find(([key]) => key === section)?.[1];
      if (title && section !== active) target.append(button(`Открыть раздел «${title}»`, () => navigate(section), undefined, 'quiet'));
    }
  }

  function control(target, input, source, path, value, label) {
    const schema = base(dereference(input));
    const variants = schemaOptions(schema);
    if (reference(source)) {
      referenceControl(target, source, path, value, label);
    } else if (schema.type === 'array' && schema.items && reference(schema.items)) {
      referenceControl(target, schema, path, value, label, true);
    } else if (source['x-editor-locales']) {
      const names = new Intl.DisplayNames(['ru'], { type: 'language' });
      const options = source['x-editor-locales'].map((locale) => ({ value: locale, label: names.of(locale), detail: locale }));
      target.append(singleChoice(label, options, value, (key) => key ? set(path, key, true) : update(() => draft.deleteIn(path), true)));
    } else if (source['x-editor-flags']) {
      const options = source['x-editor-flags'].map(([value, label]) => ({ value, label }));
      target.append(checkboxMenu(label, options, options.filter((option) => (value ?? 0) & option.value).map((option) => option.value),
        (flag, checked) => {
          const mask = data(path) ?? 0;
          set(path, checked ? mask | flag : mask & ~flag);
        }));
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
        if (path[0] === 'channels' && path.length === 2 && value?.[key] === undefined) {
          const visibleFor = property['x-editor-visible-for'];
          if (visibleFor && !visibleFor.includes(value?.type)) continue;
        }
        fields.append(field(property, [...path, key], value?.[key], labels[key] ?? key, schema.required?.includes(key)));
      }
      target.append(fields);
    } else if (schema.type === 'array' && schema.items?.enum && (value === undefined || Array.isArray(value))) {
      listChecks(target, schema, path, value, label);
    } else if (schema.type === 'array' || schema.type === 'object') {
      collection(target, schema, path, value);
    } else {
      inputControl(target, schema, path, value, label);
    }
  }

  function field(input, path, value, label, required) {
    const schema = base(dereference(input));
    const variants = schemaOptions(schema);
    const structured = schema.type === 'object' || (schema.type === 'array' && !schema.items.enum && !reference(schema.items))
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
    } else if (path.at(-1) === 'overwrites' && value === undefined) {
      overwriteMenu(wrapper, schema, path, value);
    } else if (structured && value === undefined) {
      if (path.at(-1) === 'static') wrapper.append(button('Добавить пост', () => addRecord(path, schema), 'plus', 'quiet'));
      else wrapper.append(button('Настроить', reset, 'plus', 'quiet'));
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
        const item = button(label, () => navigate(key), glyph, 'navigation-item');
        item.dataset.section = key;
        if (Object.hasOwn(root, key)) {
          const state = element('span', 'navigation-state', object(root[key]) && properties[key].additionalProperties
            ? String(Object.keys(root[key]).length) : '');
          state.setAttribute('aria-hidden', 'true');
          item.append(state);
        }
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
    if (active === 'channels' && (!value || object(value)) && !Object.keys(value ?? {}).length) {
      body.append(button('Создать базовую структуру', () => set(['channels'], {
        community: { name: 'Сообщество', type: 'category' },
        general: { name: 'общий', type: 'text', parent: 'community' },
        rules: { name: 'правила', type: 'text', parent: 'community', tag: 'rules' },
        voice: { name: 'Голосовой', type: 'voice', parent: 'community' },
      }, true), 'layers', 'primary'));
    }
    if (value === undefined && active !== 'version' && active !== 'auto-role') {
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
      schemaTools = createSchema(models);
      draft = parsed;
      opened = new Map();
      openMenus.clear();
      dirty = false;
      render();
    },
    serialize() {
      return dirty ? draft.toString({ lineWidth: 0 }) : undefined;
    },
  };
}
