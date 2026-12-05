import { addIcon } from './icons.js';

export function element(tag, className = '', text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function button(text, action, glyph, className = '') {
  const node = element('button', className, text);
  node.type = 'button';
  if (glyph) addIcon(node, glyph);
  node.addEventListener('click', action);
  return node;
}


export function singleChoice(label, options, value, onSelect, { placeholder = 'Выбрать', required = false } = {}) {
  const select = element('select', 'form-input reference-select');
  select.setAttribute('aria-label', label);
  const empty = new Option(placeholder, '', false, value === undefined || value === '');
  empty.disabled = required;
  select.append(empty);
  for (const option of options) {
    select.append(new Option(option.detail ? `${option.label} · ${option.detail}` : option.label, option.value));
  }
  if (value !== undefined && value !== '' && !options.some((option) => option.value === value)) {
    select.append(new Option(`Вне списка · ${value}`, value));
  }
  select.value = value ?? '';
  select.addEventListener('change', () => onSelect(select.value));
  return select;
}

export function checkboxMenu(label, options, values, onChange, { maximum, open = false, onToggle, focus } = {}) {
  const selected = new Set(values);
  const menu = element('details', 'checkbox-menu');
  menu.open = open;
  if (onToggle) menu.addEventListener('toggle', () => onToggle(menu.open));
  const summary = addIcon(element('summary'), 'chevron');
  const caption = element('span', 'checkbox-caption');
  summary.append(caption);
  summary.setAttribute('aria-label', label);
  const panel = element('div', 'checkbox-panel');
  const list = element('div', 'checkbox-options');
  list.setAttribute('role', 'group');
  list.setAttribute('aria-label', label);
  const available = [...options, ...[...selected].filter((value) => !options.some((option) => option.value === value))
    .map((value) => ({ value, label: String(value), detail: 'Вне списка' }))];
  const checkboxes = [];
  if (available.length > 6) {
    const search = element('input', 'checkbox-search');
    search.type = 'search';
    search.placeholder = 'Найти';
    search.setAttribute('aria-label', `Найти — ${label}`);
    search.addEventListener('input', () => {
      const term = search.value.trim().toLowerCase();
      for (const item of list.children) item.hidden = !item.textContent.toLowerCase().includes(term);
    });
    panel.append(search);
  }
  for (const option of available) {
    const row = element('label', 'checkbox-option');
    const check = element('input');
    check.type = 'checkbox';
    check.checked = selected.has(option.value);
    check.dataset.option = option.value;
    check.addEventListener('change', () => {
      const changed = onChange(option.value, check.checked);
      if (changed === false) {
        check.checked = selected.has(option.value);
        return;
      }
      if (check.checked) selected.add(option.value);
      else selected.delete(option.value);
      refresh();
    });
    const text = element('span', '', option.label);
    if (option.detail) text.append(element('small', '', option.detail));
    row.append(check, text);
    list.append(row);
    checkboxes.push(check);
  }
  if (!available.length) list.append(element('p', 'field-hint', 'Подходящих объектов пока нет'));
  panel.append(list);
  menu.append(summary, panel);
  menu.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menu.open) {
      event.stopPropagation();
      menu.open = false;
      summary.focus();
    }
  });
  function refresh() {
    const labels = available.filter((option) => selected.has(option.value)).map((option) => option.label);
    caption.textContent = labels.length > 2 ? `Выбрано: ${labels.length}` : labels.join(', ') || 'Выбрать';
    for (const check of checkboxes) check.disabled = !check.checked && selected.size >= (maximum ?? Infinity);
  }
  refresh();
  if (focus !== undefined) queueMicrotask(() => checkboxes.find((check) => check.dataset.option === String(focus))?.focus());
  return menu;
}

export function permissionRows(label, properties, values, onChange, inherited = {}) {
  const field = element('div', 'permission-editor');
  const search = element('input');
  search.type = 'search';
  search.placeholder = 'Найти разрешение';
  search.setAttribute('aria-label', `Поиск — ${label}`);
  const list = element('div', 'permission-list');
  const states = [[-1, 'Нет'], [0, 'Не задано'], [1, 'Да']];
  for (const [key, { title, description, deprecated }] of Object.entries(properties)) {
    if (deprecated && values[key] === undefined && inherited[key] === undefined) continue;
    const row = element('div', 'permission-row');
    row.dataset.permission = key;
    const caption = element('span', 'permission-name', title);
    caption.append(element('small', 'permission-description', description), element('code', 'permission-key', key));
    const choices = element('div', 'permission-states');
    choices.setAttribute('role', 'group');
    choices.setAttribute('aria-label', title);
    let value = values[key];
    const buttons = [];
    function refresh() {
      const effective = value ?? inherited[key] ?? 0;
      for (const control of buttons) {
        control.setAttribute('aria-pressed', String(Number(control.dataset.state) === effective));
      }
      reset.hidden = value === undefined;
      caption.title = value === undefined && inherited[key] !== undefined ? 'Взято из виртуальной роли' : '';
    }
    const reset = button('↶', () => {
      onChange(key, undefined);
      value = undefined;
      refresh();
    }, undefined, 'permission-reset');
    reset.setAttribute('aria-label', `Сбросить — ${title}`);
    for (const [state, title] of states) {
      const option = button(title, () => {
        onChange(key, state);
        value = state;
        refresh();
      }, undefined, 'permission-state');
      option.dataset.state = state;
      buttons.push(option);
      choices.append(option);
    }
    row.append(caption, choices, reset);
    refresh();
    list.append(row);
  }
  search.addEventListener('input', () => {
    const query = search.value.trim().toLowerCase();
    for (const row of list.children) row.hidden = !row.querySelector('.permission-name').textContent.toLowerCase().includes(query);
  });
  field.append(search, list);
  return field;
}
