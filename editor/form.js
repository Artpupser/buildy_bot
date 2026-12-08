import { isMap, isSeq } from '/assets/yaml/dist/index.js';
import { addIcon } from './icons.js';
import { groups, renderSectionNavigation, staticSections, customSections, labels, recordNames, choiceLabel, channelTemplates, newRecordNames } from './form-layout.js';
import { button, element, singleChoice, checkboxMenu, permissionRows } from './form-controls.js';
import { createSchema, object, schemaOptions, referenceChoices, nextKey } from './form-schema.js';

import { createRoleResolver } from '/assets/role-resolver.js';
import { attachMediaUpload } from './media-upload.js';
import { emojiPicker, textEmojiPicker } from './emoji-picker.js';
import { renderDiscordPreview } from './discord-preview.js';
import { openDocument, renameRecord, writeValue } from './form-document.js';
import { renderStaticWorkspace } from './static-workspace.js';
import { previewRows, previewTree } from './preview-tree.js';
import { renderServerPreview } from './server-preview.js';
import { assignedPositions, createReorder, previewMove } from './reorder.js';

export function createForm({ navigation, sectionSelect, content, onChange, onError }) {
  let models;
  let draft;
  const serverPreview = { collapsed: new Set() };
  let active = 'guild';
  let dirty = false;
  let opened = new Map();
  let focusTarget;
  let root = {};
  let schemaTools;
  let selectedChannel;
  let selectedRole;
  const staticState = {};
  let roleResolver;
  const collapsedChannels = new Set();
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

  function changed(rerender) {
    dirty = true;
    onChange();
    if (rerender) render();
  }

  function update(action, rerender = false) {
    try {
      action();
      changed(rerender);
    } catch (error) {
      onError(error.message);
    }
  }

  const write = (path, value) => writeValue(draft, path, value);

  function set(path, value, rerender = false) {
    update(() => {
      write(path, value);
      if (!rerender) {
        refreshRemoveAction(path);
        if (['channels', 'roles'].includes(path[0]) && path.length === 3 && path[2] === 'name') {
          const caption = content.querySelector('.channel-settings-heading h3');
          const node = Array.from(content.querySelectorAll('[data-preview-key]')).find((item) => item.dataset.previewKey === path[1]);
          if (caption) caption.textContent = value || path[1];
          const text = node && Array.from(node.childNodes).find((child) => child.nodeType === Node.TEXT_NODE);
          if (text) text.textContent = value || path[1];
        }
      }
    }, rerender);
  }

  function chooseItem(path, key) {
    if (path.length === 1 && path[0] === 'channels') {
      selectedChannel = key;
      return;
    }
    if (path.length === 1 && path[0] === 'roles') {
      selectedRole = key;
      return;
    }
    focusTarget = JSON.stringify([...path, key]);
    opened.set(focusTarget, true);
  }

  sectionSelect.addEventListener('change', () => navigate(sectionSelect.value));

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
    if (template) {
      Object.assign(value, { type: template[0], name: template[3] });
      const selected = entries[selectedChannel];
      if (value.type !== 'category') {
        const parent = selected?.type === 'category' ? selectedChannel : selected?.parent;
        if (entries[parent]?.type === 'category') {
          value.parent = parent;
          collapsedChannels.delete(parent);
        }
      }
    } else if (newRecordNames[last]) value.name = newRecordNames[last];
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
    if (map && last === 'roles' && Object.keys(root['virtual-roles'] ?? {}).length) {
      const row = element('div', 'creation-bar');
      const select = singleChoice('Шаблон новой роли', referenceChoices(root, 'virtual-roles'), '', () => {}, { placeholder: 'Выбрать шаблон' });
      const add = button('Создать из шаблона', () => {
        if (!select.value) return;
        const key = nextKey(data(path, true)?.toJSON() ?? {}, select.value);
        chooseItem(path, key);
        update(() => {
          if (!draft.hasIn(path)) write(path, {});
          write([...path, key], { template: select.value });
        }, true);
      }, 'layers');
      row.append(select, add);
      target.append(row);
    }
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
      try {
        renameRecord(draft, models, schemaTools, path, key, value);
        chooseItem(path, value);
        changed(true);
      } catch (error) {
        input.value = key;
        onError(error.message);
      }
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
    const reorderable = !map && items.length > 1 && object(items[0][1]);
    const list = reorderable ? element('div', 'reorder-collection') : target;
    const collectionKey = JSON.stringify(path);
    let reorder;
    if (reorderable) {
      list.dataset.reorderList = collectionKey;
      const rows = items.map(([key, item]) => ({
        key, label: item?.title || item?.description || `Элемент ${Number(key) + 1}`,
      }));
      reorder = createReorder(list, {
        preview: (source, target, placement) => previewMove(rows, source, target, placement),
        onCommit: (plan) => {
          update(() => {
            current.items = plan.ordered.map(({ key }) => current.items[Number(key)]);
          }, true);
          const nextList = Array.from(content.querySelectorAll('[data-reorder-list]'))
            .find((node) => node.dataset.reorderList === collectionKey);
          nextList?.querySelector(`[data-drag-key="${plan.index}"]`)?.focus({ preventScroll: true });
        },
      });
    }
    for (const [key, item] of items) {
      const itemPath = [...path, map ? key : Number(key)];
      const title = map ? (item?.name ? `${item.name} · ${key}` : key) : item?.title ?? `Элемент ${Number(key) + 1}`;
      const itemSchema = dereference(map ? schema.additionalProperties : schema.items);
      if (!map && !object(item) && (!schemaOptions(itemSchema) || reference(itemSchema)) && itemSchema.type !== 'object') {
        const row = element('div', 'form-list-item');
        control(row, itemSchema, itemSchema, itemPath, item, `Элемент ${Number(key) + 1}`);
        row.append(button('Удалить', () => update(() => draft.deleteIn(itemPath), true), 'trash', 'quiet'));
        list.append(row);
        continue;
      }
      const card = details(itemPath, title, (body) => {
        if (map) keyControl(path, key, body);
        control(body, itemSchema, itemSchema, itemPath, item, title);
        if (path.at(-1) !== 'overwrites') {
          body.append(button('Удалить', () => update(() => draft.deleteIn(itemPath), true), 'trash', 'quiet danger'));
        }
      });
      if (reorder) {
        const row = element('div', 'sortable-entry');
        reorder.register(row, key, title);
        row.insertBefore(card, row.lastElementChild);
        list.append(row);
      } else list.append(card);
    }
    if (reorder) {
      list.append(reorder.status);
      target.append(list);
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

  function setArrayChoice(path, value, checked) {
    const current = data(path, true);
    if (!current) set(path, [value]);
    else if (checked) update(() => current.add(draft.createNode(value)));
    else update(() => {
      for (let index = current.items.length - 1; index >= 0; index--) {
        if (current.items[index]?.value === value) current.delete(index);
      }
    });
  }

  function editPermissions(target, schema, path, value, label) {
    const owner = data(path.slice(0, -1), true);
    const selected = isMap(owner) ? owner.get('template') : undefined;
    let inherited;
    if (selected) {
      try {
        inherited = roleResolver.template(selected).permissions;
      } catch (error) {
        target.append(element('p', 'field-hint', error.message));
      }
    }
    target.append(permissionRows(label, schema.properties, schema['x-editor-permission-groups'], value ?? {}, (keys, state) => {
      if (!keys.length) return;
      update(() => {
        if (state === undefined) {
          if (!draft.hasIn(path)) return;
          for (const key of keys) draft.deleteIn([...path, key]);
          if (!data(path, true).items.length) draft.deleteIn(path);
        } else if (!draft.hasIn(path)) {
          write(path, Object.fromEntries(keys.map((key) => [key, state])));
        } else {
          for (const key of keys) write([...path, key], state);
        }
        refreshRemoveAction(path);
      });
    }, inherited));
  }

  function inputControl(target, schema, source, path, value, label) {
    const choices = schema.enum ?? (Object.hasOwn(schema, 'const') ? [schema.const] : null);
    const number = schema.type === 'integer' || schema.type === 'number';
    const bool = schema.type === 'boolean';
    const media = schema.pattern?.startsWith('^data:');
    const field = path.at(-1);
    const multiline = ['topic', 'text', 'description', 'message'].includes(field);
    const color = path.at(-1) === 'color';
    const dateTime = schema.format === 'date-time';
    const input = element(choices ? 'select' : multiline ? 'textarea' : 'input', 'form-input');
    input.setAttribute('aria-label', label);
    if (choices) {
      if (value === undefined) input.append(new Option('Выбрать', '', true, true));
      for (const [index, item] of choices.entries()) input.append(new Option(schema['x-editor-labels']?.[item] ?? choiceLabel(path.at(-1), item), String(index)));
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
    const inlineEmoji = source['x-editor-inline-emoji'] || schema['x-editor-inline-emoji'];
    const emojiText = schema.type === 'string' && !choices && !schema.pattern && !schema.format &&
      (inlineEmoji || ['name', 'title', 'topic', 'description', 'custom_message', 'tags'].includes(field));
    if (emojiText) {
      const maxLengthByType = source['x-editor-max-length-by-type'];
      const maxLength = maxLengthByType?.[root.channels?.[path[1]]?.type];
      if (Number.isInteger(maxLength)) input.maxLength = maxLength;
      target.append(input, textEmojiPicker(input, { label, mode: inlineEmoji ? 'inline' : 'unicode', emojis: root.emojis }));
      if (inlineEmoji) {
        const preview = element('div', 'emoji-field-preview');
        preview.setAttribute('aria-label', 'Предпросмотр эмодзи');
        const refresh = () => {
          preview.hidden = !/\{\{emoji:|<a?:/.test(input.value);
          if (!preview.hidden) renderDiscordPreview(preview, input.value, [], root.emojis);
        };
        target.append(preview);
        input.addEventListener('input', refresh);
        refresh();
      }
    } else target.append(input);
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
      file.setAttribute('aria-label', `Загрузить файл — ${label}`);
      const profile = { emojis: 'emoji', stickers: 'sticker', soundboard: 'soundboard', 'static-media': 'library', roles: 'role-icon', 'virtual-roles': 'role-icon' }[path[0]] ?? 'guild';
      attachMediaUpload(file, profile, (data) => {
        if (!new RegExp(schema.pattern).test(data)) return onError('Формат файла не поддерживается.');
        set(path, data, true);
      }, onError);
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
    if (kind === 'virtual-roles' && path[0] === 'virtual-roles') {
      for (let index = options.length - 1; index >= 0; index--) {
        let candidate = options[index].value;
        const seen = new Set();
        while (candidate && !seen.has(candidate)) {
          if (candidate === path[1]) {
            options.splice(index, 1);
            break;
          }
          seen.add(candidate);
          candidate = root['virtual-roles']?.[candidate]?.template;
        }
      }
    }
    if (kind === 'emojis') {
      const current = element('div', 'emoji-field-current');
      const show = (emoji) => {
        if (emoji?.startsWith('@emoji:')) renderDiscordPreview(current, `{{emoji:${emoji.slice(7)}}}`, [], root.emojis);
        else current.textContent = emoji || 'Эмодзи не выбран';
      };
      show(value);
      target.append(current, emojiPicker({
        label, mode: 'reference', emojis: root.emojis, choose(emoji) {
          set(path, emoji);
          show(emoji);
        },
      }));
      return;
    }
    if (array) {
      const selected = Array.isArray(value) ? value.filter((key) => typeof key === 'string') : [];
      target.append(checkboxMenu(label, options, selected, (key, checked) => setArrayChoice(path, key, checked),
        { maximum: input.maxItems }));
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
    if (source['x-editor-permissions']) {
      editPermissions(target, source, path, value, label);
    } else if (reference(source)) {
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
        if (path[0] === 'channels' && path.length === 2 && key === 'static') continue;
        if (path[0] === 'channels' && path.length === 2 && value?.[key] === undefined) {
          const visibleFor = property['x-editor-visible-for'];
          if (visibleFor && !visibleFor.includes(value?.type)) continue;
        }
        let inherited;
        if ((['roles', 'virtual-roles'].includes(path[0]) && path.length === 2 || path[0] === 'everyone')
          && key !== 'template' && key !== 'permissions' && value?.[key] === undefined && value?.template) {
          try {
            inherited = roleResolver.template(value.template)[key];
          } catch {}
        }
        fields.append(field(property, [...path, key], value?.[key], labels[key] ?? key, schema.required?.includes(key), inherited));
      }
      target.append(fields);
    } else if (schema.type === 'array' && schema.items?.enum && (value === undefined || Array.isArray(value))) {
      const options = schema.items.enum.map((key) => ({ value: key, label: choiceLabel(path.at(-1), key) }));
      target.append(checkboxMenu(label, options, value ?? [], (key, checked) => setArrayChoice(path, key, checked),
        { maximum: schema.maxItems }));
    } else if (schema.type === 'array' || schema.type === 'object') {
      collection(target, schema, path, value);
    } else {
      inputControl(target, schema, source, path, value, label);
    }
  }

  function field(input, path, value, label, required, inherited) {
    const schema = base(dereference(input));
    const variants = schemaOptions(schema);
    const permissions = Boolean(input['x-editor-permissions']);
    const structured = !permissions && (schema.type === 'object'
      || (schema.type === 'array' && !schema.items.enum && !reference(schema.items))
      || (variants && !reference(input) && variants.every((variant) => dereference(variant).type === 'object')));
    const heading = element('div', 'field-heading');
    const title = element('div', 'field-title', label);
    const wrapper = element('div', structured || permissions ? 'form-field wide' : 'form-field');
    const controls = element('div', 'field-control');
    if (required) title.append(element('span', 'required-mark', ' *'));
    heading.append(title);
    wrapper.append(heading, controls);
    if (inherited !== undefined) {
      const text = typeof inherited === 'boolean' ? inherited ? 'Да' : 'Нет' : inherited;
      controls.append(element('span', 'inherited-setting', `Из шаблона: ${text}`));
    }
    const reset = () => set(path, starter(input), true);
    if (input.description) {
      const help = element('details', 'field-help');
      help.append(element('summary', '', 'Что это?'), element('p', '', input.description));
      heading.append(help);
    }
    if (value === null) {
      controls.append(element('span', 'null-label', 'Значение очищено'), button('Задать', reset, 'plus', 'quiet'));
    } else if (path.at(-1) === 'overwrites' && value === undefined) {
      overwriteMenu(controls, schema, path, value);
    } else if (structured && value === undefined) {
      controls.append(button('Настроить', reset, 'plus', 'quiet'));
    } else if ((schema.type === 'object' && schema.properties && !object(value) && (!permissions || value !== undefined))
      || (!structured && value !== undefined && !matches(schema, value))) {
      controls.append(element('p', 'field-hint', 'Тип значения отличается от схемы.'), button('Заменить', reset));
    } else if (structured) {
      controls.append(details(path, 'Настройки', (body) => control(body, input, input, path, value, label)));
    } else {
      control(controls, input, input, path, value, label);
    }
    rowActions(wrapper, path, input, value, required);
    return wrapper;
  }

  function focusPreview(key, handle = false) {
    const attribute = handle ? 'dragKey' : 'previewKey';
    Array.from(content.querySelectorAll(handle ? '[data-drag-key]' : '[data-preview-key]'))
      .find((node) => node.dataset[attribute] === key)?.focus({ preventScroll: true });
  }

  function recordWorkspace(body, schema, entries, section) {
    const channels = section === 'channels';
    const layout = element('div', 'channel-workspace');
    const sidebar = element('div', 'channel-sidebar');
    const editor = element('section', 'channel-settings');
    let selected = channels ? selectedChannel : selectedRole;
    if (!selected || !Object.hasOwn(entries, selected)) selected = Object.keys(entries)[0];
    chooseItem([section], selected);
    const rows = previewRows(entries, { channels, roleResolver });
    sidebar.append(previewTree(rows, {
      selected, collapsed: collapsedChannels, tree: channels, descending: !channels,
      label: channels ? 'Дерево каналов Discord' : 'Иерархия ролей Discord',
      empty: channels ? 'Каналов пока нет' : 'Ролей пока нет',
      aliases: channels ? 'channel' : 'role',
      onSelect: (key) => {
        chooseItem([section], key);
        render();
        focusPreview(key);
      },
      onMove: (plan) => {
        if (rows.some((row) => !object(entries[row.key])) || rows.length > (channels ? 500 : 250)) {
          onError('Исправьте структуру раздела, чтобы изменить порядок.');
          return;
        }
        update(() => {
          if (channels && plan.parentChanged) {
            const path = [section, plan.item.key, 'parent'];
            if (plan.parent) {
              write(path, plan.parent);
              collapsedChannels.delete(plan.parent);
            } else draft.deleteIn(path);
          }
          for (const [key, position] of assignedPositions(plan.ordered, !channels)) {
            if (entries[key].position !== position) write([section, key, 'position'], position);
          }
          chooseItem([section], plan.item.key);
        }, true);
        focusPreview(plan.item.key, true);
      },
    }));
    addItem(sidebar, [section], schema, true);
    const spec = entries[selected];
    const current = rows.find((row) => row.key === selected);
    if (selected && object(spec)) {
      const title = element('div', 'channel-settings-heading');
      title.append(element('h3', '', current.label));
      keyControl([section], selected, title);
      editor.append(title);
      const path = [section, selected];
      const item = dereference(schema.additionalProperties);
      control(editor, item, item, path, spec, current.label);
      if (channels && ['text', 'announcement'].includes(spec.type)) {
        editor.append(button('Статические посты', () => {
          staticState.channel = selected;
          staticState.post = undefined;
          navigate('content-posts');
        }, 'list', 'quiet'));
      }
      editor.append(button('Убрать из конфига', () => update(() => {
        draft.deleteIn(path);
        if (channels && spec.type === 'category') {
          for (const [key, channel] of Object.entries(entries)) {
            if (channel?.parent === path[1]) draft.deleteIn([section, key, 'parent']);
          }
        }
      }, true), 'trash', 'quiet danger'));
    } else if (selected) {
      editor.append(element('p', 'field-hint', 'Тип значения отличается от схемы.'),
        button('Заменить', () => set([section, selected], channels ? { type: 'text', name: selected } : { name: selected }, true)));
    } else {
      editor.append(element('p', 'field-hint', channels ? 'Добавьте канал или категорию, чтобы настроить их.' : 'Добавьте роль, чтобы настроить её.'));
    }
    layout.append(sidebar, editor);
    body.append(layout);
  }

  function featureLink(label, url) {
    const link = element('a', 'external-link', label);
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  }

  function renderServerFeatures(body, properties) {
    const links = element('div', 'field-actions');
    if (active === 'migrations') {
      const schema = properties.migrations.properties;
      for (const [kind, title] of [['channels', 'Каналы и категории'], ['roles', 'Роли']]) {
        body.append(element('h3', '', title));
        const entries = Object.entries(root[kind] ?? {});
        if (!entries.length) {
          body.append(button(kind === 'roles' ? 'Перейти к ролям' : 'Перейти к каналам', () => navigate(kind), 'link', 'quiet'));
          continue;
        }
        const previous = Object.entries(root.origin?.[kind] ?? {}).map(([key, id]) => ({
          value: id, label: `${key} · ${id}`,
        }));
        const fields = element('div', 'form-fields');
        for (const [key, spec] of entries) {
          const label = spec?.name && spec.name !== key ? `${spec.name} (${key})` : key;
          const row = field(schema[kind].additionalProperties, ['migrations', kind, key], root.migrations?.[kind]?.[key], label);
          const assigned = root.migrations?.[kind]?.[key];
          if (previous.length) {
            row.querySelector('.field-control').append(singleChoice(`ID из экспорта — ${label}`, previous, assigned, (id) => {
              if (id) set(['migrations', kind, key], id, true);
            }, { placeholder: 'Выбрать ID из экспорта' }));
          }
          fields.append(row);
        }
        body.append(fields);
      }
      return;
    }
    if (active === 'carl-bot') {
      const fields = element('div', 'form-fields');
      for (const [key, schema] of Object.entries(properties['carl-bot'].properties)) {
        fields.append(field(schema, ['carl-bot', key], root['carl-bot']?.[key], labels[key]));
      }
      body.append(fields);
      links.append(featureLink('Открыть панель Carl-bot', 'https://carl.gg/'),
        featureLink('Модерация', 'https://docs.carl.gg/#/moderation'),
        featureLink('Автороли', 'https://docs.carl.gg/#/roles'),
        featureLink('Автоприветствие', 'https://docs.carl.gg/#/greetings'));
      body.append(links);
      return;
    }
    const fields = element('div', 'form-fields');
    const keys = {
      'boost-1': ['icon', 'splash', 'premium_progress_bar_enabled'],
      'boost-2': ['banner'],
      'boost-3': ['banner'],
      discovery: ['discoverable', 'description', 'preferred_locale'],
    }[active];
    if (active === 'discovery') {
      links.append(featureLink('Требования к «Путешествиям»', 'https://support.discord.com/hc/ru/articles/360030843331-How-to-enable-your-server-for-Server-Discovery'));
    } else {
      links.append(featureLink('Возможности уровней буста', 'https://support.discord.com/hc/en-us/articles/360028038352-Server-Boosting-FAQ'));
    }
    for (const key of keys) {
      const label = active === 'boost-3' && key === 'banner' ? 'Анимированный баннер' : labels[key] ?? key;
      fields.append(field(properties.guild.properties[key], ['guild', key], root.guild?.[key], label));
    }
    if (active === 'boost-2') {
      const schema = models['Config.roles.entry'].properties.icon;
      for (const [key, role] of Object.entries(root.roles ?? {})) {
        fields.append(field(schema, ['roles', key, 'icon'], role?.icon, `Значок роли «${role?.name || key}»`));
      }
      if (!Object.keys(root.roles ?? {}).length) links.append(button('Настроить роли', () => navigate('roles'), 'role', 'quiet'));
    }
    if (active === 'boost-3') {
      links.append(featureLink('Настроить короткую ссылку в Discord', 'https://support.discord.com/hc/en-us/articles/115001542132-Custom-Invite-Link'));
    }
    body.append(fields, links);
  }

  function render() {
    if (!draft || !models) return;
    for (const detail of content.querySelectorAll('details[data-form-path]')) opened.set(detail.dataset.formPath, detail.open);
    root = draft.toJS({ maxAliasCount: 0 }) ?? {};
    roleResolver = createRoleResolver(root['virtual-roles']);
    const properties = models.Config.properties;
    if (!Object.hasOwn(properties, active) && !Object.hasOwn(staticSections, active) && !customSections.has(active)) active = 'version';
    const section = renderSectionNavigation(navigation, sectionSelect, { properties, root, active, navigate });
    const schema = properties[active];
    const value = Object.hasOwn(root, active) ? root[active] : undefined;
    const heading = element('div', 'category-heading');
    const chip = element('span', 'category-icon');
    addIcon(chip, section[2]);
    const title = element('h2', '', section[1]);
    title.id = 'section-title';
    heading.append(chip, title);
    content.replaceChildren(heading);
    const body = element('div', 'category-body');
    content.append(body);
    if (active === 'server-preview') {
      body.append(renderServerPreview(root, roleResolver, serverPreview));
      return;
    }
    if (customSections.has(active)) {
      renderServerFeatures(body, properties);
      return;
    }
    if (Object.hasOwn(staticSections, active)) {
      body.append(renderStaticWorkspace(root, staticSections[active], staticState, {
        write, remove: (path) => draft.deleteIn(path), update, rerender: render, error: onError,
        renderPostPlacement: (path, value) => field(models['Config.channels.entry.static.entry'].properties['image-placement'],
          [...path, 'image-placement'], value, 'Расположение изображений'),
        openSection: (tab) => navigate(Object.keys(staticSections).find((key) => staticSections[key] === tab)),
      }));
      return;
    }
    if (active === 'channels' && (!value || object(value)) && !Object.keys(value ?? {}).length) {
      body.append(button('Создать базовую структуру', () => set(['channels'], {
        community: { name: 'Сообщество', type: 'category' },
        general: { name: 'общий', type: 'text', parent: 'community' },
        rules: { name: 'правила', type: 'text', parent: 'community', tag: 'rules' },
        voice: { name: 'Голосовой', type: 'voice', parent: 'community' },
      }, true), 'layers', 'primary'));
    }
    if (['channels', 'roles'].includes(active) && (value === undefined || object(value))) {
      recordWorkspace(body, schema, value ?? {}, active);
    } else if (value === undefined && active !== 'version') {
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
      models = nextModels;
      schemaTools = createSchema(models);
      draft = openDocument(text);
      opened = new Map();
      openMenus.clear();
      collapsedChannels.clear();
      selectedChannel = undefined;
      selectedRole = undefined;
      staticState.request?.abort();
      Object.assign(staticState, { channel: undefined, post: undefined, asset: undefined, results: undefined, query: undefined });
      dirty = false;
      render();
    },
    serialize() {
      return dirty ? draft.toString({ lineWidth: 0 }) : undefined;
    },
  };
}
