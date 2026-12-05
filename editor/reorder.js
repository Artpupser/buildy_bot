import { button, element } from './form-controls.js';

export function groupedRows(rows, descending = false) {
  const groups = new Map([[null, []]]);
  for (const row of rows) if (row.category) groups.set(row.key, []);
  const sorted = [...rows].sort((a, b) => {
    const left = Number.isInteger(a.position) ? a.position : null;
    const right = Number.isInteger(b.position) ? b.position : null;
    if (left === null || right === null) return left === right ? 0 : left === null ? 1 : -1;
    return descending ? right - left : left - right;
  });
  for (const row of sorted) {
    const parent = !row.category && groups.has(row.parent) ? row.parent : null;
    groups.get(parent).push(row);
  }
  return groups;
}

export function previewMove(rows, source, target, placement, { descending = false, tree = false } = {}) {
  const item = rows.find((row) => row.key === source);
  const anchor = rows.find((row) => row.key === target);
  if (!item || source === target || (target !== null && !anchor)) return;
  const groups = groupedRows(rows, descending);
  const oldParent = [...groups.keys()].find((key) => groups.get(key).some((row) => row.key === source));
  const anchorParent = anchor && [...groups.keys()].find((key) => groups.get(key).some((row) => row.key === target));
  if (placement === 'inside' && (!tree || !anchor?.category || item.category)) return;
  const parent = placement === 'inside' ? target : anchorParent ?? null;
  if (item.category && parent !== null) return;
  if (tree && parent !== null && parent !== oldParent && groups.get(parent).length >= 50) return;
  const previous = groups.get(oldParent);
  const from = previous.findIndex((row) => row.key === source);
  previous.splice(from, 1);
  const siblings = groups.get(parent);
  const anchorIndex = siblings.findIndex((row) => row.key === target);
  const index = anchorIndex < 0 ? siblings.length : anchorIndex + Number(placement === 'after');
  if (parent === oldParent && index === from) return;
  siblings.splice(index, 0, item);
  const ordered = groups.get(null).flatMap((row) => groups.has(row.key) ? [row, ...groups.get(row.key)] : [row]);
  return { item, anchor, parent, index, placement, ordered, parentChanged: parent !== oldParent || (tree && !parent && item.parent != null) };
}

export function assignedPositions(ordered, descending = false) {
  if (!descending) return ordered.map((row, position) => [row.key, position]);
  const slots = new Set(ordered.map((row) => row.position).filter((value) => Number.isInteger(value) && value >= 1 && value <= 250));
  for (let value = 1; slots.size < ordered.length; value++) slots.add(value);
  const positions = [...slots].sort((left, right) => right - left);
  return ordered.map((row, index) => [row.key, positions[index]]);
}

export function createReorder(container, { preview, onCommit }) {
  const targets = new Map();
  const status = element('div', 'move-status');
  status.setAttribute('role', 'status');
  status.hidden = true;
  let source;
  let activeHandle;
  let marker;
  let clickMode = false;

  function message(plan) {
    if (!plan) return 'Выберите новое место';
    const name = plan.anchor?.label;
    if (plan.placement === 'inside') return `В категорию «${name}»`;
    if (name) return plan.placement === 'before' ? `Перед «${name}»` : `После «${name}»`;
    return 'В конец верхнего уровня';
  }

  function paint(row, plan) {
    if (marker) delete marker.dataset.dropPreview;
    marker = plan ? row : undefined;
    if (marker) marker.dataset.dropPreview = plan.placement;
    status.textContent = message(plan);
  }

  function clear(restoreFocus = false) {
    paint();
    for (const { controls } of targets.values()) controls.hidden = true;
    container.classList.remove('is-moving', 'is-picking');
    status.hidden = true;
    if (activeHandle) activeHandle.setAttribute('aria-pressed', 'false');
    if (restoreFocus) activeHandle?.focus();
    activeHandle = undefined;
    source = undefined;
    clickMode = false;
  }

  function commit(plan) {
    if (!plan) return;
    clear();
    onCommit(plan);
  }

  function start(key, handle, pick) {
    clear();
    source = key;
    activeHandle = handle;
    clickMode = pick;
    handle.setAttribute('aria-pressed', 'true');
    status.hidden = false;
    status.textContent = 'Выберите новое место';
    container.classList.add('is-moving');
    if (!pick) return;
    container.classList.add('is-picking');
    for (const [target, { row, controls, actions }] of targets) {
      let found = false;
      for (const [mode, control] of actions) {
        const plan = preview(source, target, mode);
        control.hidden = !plan;
        control.onfocus = control.onpointerenter = () => paint(row, plan);
        control.onclick = () => commit(plan);
        found ||= Boolean(plan);
      }
      controls.hidden = !found;
    }
  }

  function rowAt(event) {
    let row = event.target.closest?.('[data-reorder-row]');
    while (row && container.contains(row)) {
      if (targets.get(row.dataset.reorderRow || null)?.row === row) return row;
      row = row.parentElement?.closest('[data-reorder-row]');
    }
  }

  function candidate(row, event) {
    if (!row || source === undefined) return;
    const target = row.dataset.reorderRow;
    if (!target) return preview(source, null, 'after');
    const { top, height } = row.getBoundingClientRect();
    const relative = height ? (event.clientY - top) / height : .5;
    if (relative > .25 && relative < .75 && targets.get(target)?.actions.has('inside')) {
      const inside = preview(source, target, 'inside');
      if (inside) return inside;
    }
    return preview(source, target, relative < .5 ? 'before' : 'after');
  }

  container.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && source !== undefined) {
      event.preventDefault();
      clear(true);
    }
  });
  container.addEventListener('dragover', (event) => {
    if (source === undefined || clickMode) return;
    const row = rowAt(event);
    const plan = candidate(row, event);
    if (plan) event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = plan ? 'move' : 'none';
    paint(row, plan);
  });
  container.addEventListener('dragleave', (event) => {
    if (source !== undefined && !clickMode && (!event.relatedTarget || !container.contains(event.relatedTarget))) paint();
  });
  container.addEventListener('drop', (event) => {
    if (source === undefined || clickMode) return;
    event.preventDefault();
    const plan = candidate(rowAt(event), event);
    if (plan) commit(plan);
    else clear();
  });

  function register(row, key, label, { inside = false, endpoint = false } = {}) {
    row.dataset.reorderRow = key ?? '';
    const actions = new Map();
    const controls = element('div', 'move-options');
    controls.hidden = true;
    for (const [mode, text] of endpoint ? [['after', 'Сюда']] : [
      ['before', 'Перед'], ['after', 'После'], ...(inside ? [['inside', 'Внутрь']] : []),
    ]) {
      const control = element('button', 'quiet', text);
      control.type = 'button';
      control.setAttribute('aria-label', endpoint ? label : `${text} — ${label}`);
      actions.set(mode, control);
      controls.append(control);
    }
    targets.set(key, { row, controls, actions });
    if (!endpoint) {
      const handle = button('', () => {
        if (source === key && clickMode) clear(true);
        else start(key, handle, true);
      }, 'grip', 'move-handle');
      handle.dataset.dragKey = key;
      handle.draggable = true;
      handle.title = 'Перетащите или нажмите, чтобы выбрать место';
      handle.setAttribute('aria-label', `Переместить — ${label}`);
      handle.setAttribute('aria-pressed', 'false');
      handle.addEventListener('dragstart', (event) => {
        if (!event.dataTransfer) return;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', label);
        event.dataTransfer.setDragImage?.(row, 12, Math.round(row.offsetHeight / 2));
        start(key, handle, false);
      });
      handle.addEventListener('dragend', () => clear());
      row.prepend(handle);
    }
    row.append(controls);
  }

  return { register, status };
}
