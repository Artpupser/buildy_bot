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
