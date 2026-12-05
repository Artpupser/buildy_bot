import { button, element } from './form-controls.js';

const channelIcons = {
  category: 'folder', voice: 'sound', stage: 'sound', announcement: 'alert', forum: 'list', media: 'sticker', text: 'hash',
};

export function channelTree(channels, selected, collapsed, onSelect) {
  const tree = element('nav', 'channel-tree');
  tree.setAttribute('aria-label', 'Дерево каналов Discord');
  const root = element('ul', 'channel-root');
  const entries = Object.entries(channels)
    .sort(([, left], [, right]) => (left?.position ?? Infinity) - (right?.position ?? Infinity));
  const categories = new Map(entries.filter(([, entry]) => entry?.type === 'category').map(([key]) => [key, []]));
  const top = [];
  for (const entry of entries) {
    const [, spec] = entry;
    if (spec?.type !== 'category' && categories.has(spec?.parent)) categories.get(spec.parent).push(entry);
    else top.push(entry);
  }

  function item([key, spec]) {
    const category = categories.get(key);
    const listItem = element('li');
    const row = element('div', category ? 'channel-node category-node' : 'channel-node');
    const select = button(spec?.name || key, () => onSelect(key), channelIcons[spec?.type] ?? 'hash', 'channel-select');
    select.dataset.channel = key;
    select.title = key;
    if (key === selected) select.setAttribute('aria-current', 'true');
    if (!category && spec?.parent && !categories.has(spec.parent)) {
      select.append(element('span', 'orphan-marker', 'Без категории'));
    }
    if (category?.length) {
      const children = element('ul', 'channel-children');
      children.hidden = collapsed.has(key);
      const toggle = button('', () => {
        if (collapsed.has(key)) collapsed.delete(key);
        else collapsed.add(key);
        children.hidden = collapsed.has(key);
        toggle.setAttribute('aria-expanded', String(!children.hidden));
      }, 'chevron', 'category-toggle');
      toggle.setAttribute('aria-label', `Показать или скрыть каналы — ${spec?.name || key}`);
      toggle.setAttribute('aria-expanded', String(!children.hidden));
      row.append(toggle);
      children.append(...category.map(item));
      listItem.append(row, children);
    } else listItem.append(row);
    row.append(select);
    return listItem;
  }
  root.append(...top.map(item));
  if (!top.length) tree.append(element('p', 'field-hint', 'Каналов пока нет'));
  tree.append(root);
  return tree;
}
