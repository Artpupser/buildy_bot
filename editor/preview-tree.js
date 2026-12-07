import { button, element } from './form-controls.js';
import { object } from './form-schema.js';
import { createReorder, groupedRows, previewMove } from './reorder.js';

const channelIcons = { category: 'folder', voice: 'sound', stage: 'sound', announcement: 'alert', forum: 'list', media: 'sticker' };

export function previewRows(entries, { channels, roleResolver }) {
  return Object.entries(entries).map(([key, spec]) => {
    let effective = spec;
    if (!channels && object(spec)) {
      try {
        effective = roleResolver.merge(spec);
      } catch {}
    }
    return {
      key, label: effective?.name || key, position: effective?.position,
      color: !channels && /^#[0-9a-f]{6}$/i.test(effective?.color ?? '') ? effective.color : undefined,
      parent: channels ? spec?.parent : undefined,
      category: channels && spec?.type === 'category',
      icon: channels ? channelIcons[spec?.type] ?? 'hash' : 'role',
    };
  });
}

export function previewTree(rows, { selected, collapsed, label, empty, tree = false, aliases, onSelect, onMove, descending = false }) {
  const nav = element('nav', 'channel-tree');
  nav.setAttribute('aria-label', label);
  const root = element('ul', 'channel-root');
  const groups = groupedRows(rows, descending);
  const reorder = onMove && createReorder(nav, {
    preview: (source, target, placement) => previewMove(rows, source, target, placement, { descending, tree }),
    onCommit: onMove,
  });

  function renderItem(item) {
    const items = groups.get(item.key);
    const node = element('li');
    const row = element('div', items ? 'channel-node category-node' : 'channel-node');
    reorder?.register(row, item.key, item.label, { inside: Boolean(items) });
    const select = button(item.label, () => onSelect(item.key), item.icon, 'channel-select');
    select.dataset.previewKey = item.key;
    if (aliases) select.dataset[aliases] = item.key;
    select.title = item.key;
    if (item.color && item.color !== '#000000') {
      const swatch = element('span', 'role-swatch');
      swatch.style.backgroundColor = item.color;
      swatch.setAttribute('aria-hidden', 'true');
      select.prepend(swatch);
    }
    if (item.key === selected) select.setAttribute('aria-current', 'true');
    if (item.parent && !groups.has(item.parent)) select.append(element('span', 'orphan-marker', 'Без категории'));
    if (items?.length) {
      const children = element('ul', 'channel-children');
      children.hidden = collapsed.has(item.key);
      const toggle = button('', () => {
        if (collapsed.has(item.key)) collapsed.delete(item.key);
        else collapsed.add(item.key);
        children.hidden = collapsed.has(item.key);
        toggle.setAttribute('aria-expanded', String(!children.hidden));
      }, 'chevron', 'category-toggle');
      toggle.setAttribute('aria-label', `Показать или скрыть каналы — ${item.label}`);
      toggle.setAttribute('aria-expanded', String(!children.hidden));
      row.insertBefore(toggle, row.lastElementChild);
      children.append(...items.map(renderItem));
      node.append(row, children);
    } else node.append(row);
    row.insertBefore(select, reorder ? row.lastElementChild : null);
    return node;
  }
  root.append(...groups.get(null).map(renderItem));
  if (!rows.length) nav.append(element('p', 'field-hint', empty));
  nav.append(root);
  if (reorder && tree && rows.length) {
    const endpoint = element('div', 'root-drop-target', 'Верхний уровень');
    reorder.register(endpoint, null, 'Поместить на верхний уровень', { endpoint: true });
    nav.append(endpoint);
  }
  if (reorder) nav.append(reorder.status);
  return nav;
}
