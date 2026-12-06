import { button, element } from './form-controls.js';
import { emojiImageSource } from './discord-preview.js';
import { discordEmojiPattern } from '/assets/inline-emoji.js';

const categories = {
  'Smileys & Emotion': 'Смайлы и эмоции',
  'People & Body': 'Люди и жесты',
  'Animals & Nature': 'Животные и природа',
  'Food & Drink': 'Еда и напитки',
  'Travel & Places': 'Путешествия и места',
  Activities: 'Занятия и спорт',
  Objects: 'Предметы',
  Symbols: 'Символы',
  Flags: 'Флаги',
};
const pageSize = 144;
const normalize = (text) => text.toLowerCase().replaceAll('ё', 'е').replace(/[_-]/g, ' ');
const dialog = document.querySelector('#emoji-dialog');
const tabs = document.querySelector('#emoji-tabs');
const tabButtons = [...tabs.querySelectorAll('button')];
const codeTab = tabs.querySelector('[data-emoji-tab="code"]');
const browser = document.querySelector('#emoji-browser');
const search = document.querySelector('#emoji-search');
const category = document.querySelector('#emoji-category');
const grid = document.querySelector('#emoji-grid');
const more = document.querySelector('#emoji-more');
const codeForm = document.querySelector('#emoji-code-form');
const codeInput = document.querySelector('#emoji-code');
const status = document.querySelector('#emoji-status');
const formattedCount = new Intl.NumberFormat('ru');
let active;
let tab;
let catalog;
let loading;
let filtered = [];
let shown = 0;

for (const [value, label] of Object.entries(categories)) category.add(new Option(label, value));

function loadCatalog() {
  if (catalog || loading) return;
  loading = fetch('/assets/emoji-catalog.json').then((response) => {
    if (!response.ok) throw new Error('Emoji catalog unavailable');
    return response.json();
  }).then(({ groups }) => {
    catalog = Object.fromEntries(Object.entries(groups).map(([group, entries]) => [group,
      entries.map(([value, name, translation, keywords]) => ({
        value, label: translation || name, searchText: normalize(`${name} ${translation} ${keywords} ${value}`),
      })),
    ]));
    if (dialog.open && tab === 'unicode') filter();
  }).catch(() => {
    if (dialog.open && tab === 'unicode') setStatus('Каталог эмодзи не загрузился. Закройте окно и откройте его снова.', true);
  }).finally(() => { loading = undefined; });
}

function setStatus(message, invalid = false) {
  status.textContent = message;
  status.dataset.error = String(invalid);
}

function pick(value) {
  const issue = active.choose(value);
  if (typeof issue === 'string') {
    setStatus(issue, true);
    return;
  }
  dialog.close();
  active.focus();
}

function showPage() {
  const page = document.createDocumentFragment();
  for (const entry of filtered.slice(shown, shown + pageSize)) {
    const item = button(entry.value, () => pick(entry.payload ?? entry.value), undefined, 'emoji-tile');
    item.setAttribute('aria-label', entry.label);
    item.title = entry.label;
    if (tab === 'server') item.classList.add('emoji-server-tile');
    if (tab === 'server' && entry.image) {
      const image = element('img');
      image.src = entry.image;
      image.alt = '';
      image.loading = 'lazy';
      image.addEventListener('error', () => { item.textContent = ':' + entry.label + ':'; }, { once: true });
      item.replaceChildren(image);
    }
    page.append(item);
  }
  grid.append(page);
  shown = grid.childElementCount;
  more.hidden = shown >= filtered.length;
  setStatus(filtered.length
    ? `Показано ${formattedCount.format(shown)} из ${formattedCount.format(filtered.length)}`
    : tab === 'server' && !active.server.length ? 'В конфигурации пока нет серверных эмодзи.' : 'Эмодзи не найдены.');
}

function filter() {
  shown = 0;
  grid.replaceChildren();
  grid.parentElement.scrollTop = 0;
  more.hidden = true;
  if (tab === 'code') return;
  if (tab === 'unicode' && !catalog) {
    setStatus('Загружаем каталог…');
    loadCatalog();
    return;
  }
  const terms = normalize(search.value).trim().split(/\s+/).filter(Boolean);
  const items = tab === 'server' ? active.server : category.value ? catalog[category.value] : Object.values(catalog).flat();
  filtered = terms.length ? items.filter((item) => terms.every((term) => item.searchText.includes(term))) : items;
  showPage();
}

function switchTab(next) {
  tab = next;
  for (const control of tabButtons) control.setAttribute('aria-pressed', String(control.dataset.emojiTab === tab));
  browser.hidden = tab === 'code';
  codeForm.hidden = tab !== 'code';
  category.hidden = tab !== 'unicode';
  search.placeholder = tab === 'server' ? 'Название или ключ эмодзи' : 'Например, ракета, heart, 🇧🇷';
  search.value = '';
  setStatus('');
  filter();
  (tab === 'code' ? codeInput : search).focus();
}

for (const control of tabButtons) control.addEventListener('click', () => switchTab(control.dataset.emojiTab));
search.addEventListener('input', filter);
category.addEventListener('change', filter);
more.addEventListener('click', () => {
  const first = shown;
  showPage();
  grid.children[first]?.focus();
});
codeForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const value = codeInput.value.trim();
  if (discordEmojiPattern.exec(value)?.[0] !== value) {
    setStatus('Вставьте код в формате <:имя:ID> или <a:имя:ID>.', true);
    return;
  }
  pick(value);
});
dialog.addEventListener('close', () => {
  if (dialog.open) return;
  active = undefined;
  filtered = [];
  grid.replaceChildren();
});

export function emojiPicker({ label, mode = 'unicode', emojis, choose, focus }) {
  const trigger = button('Эмодзи', () => {
    active = {
      choose,
      focus: focus ?? (() => trigger.focus()),
      server: mode === 'unicode' ? [] : Object.entries(emojis ?? {}).map(([key, emoji]) => ({
        value: `:${emoji?.name || key}:`,
        label: emoji?.name || key,
        searchText: normalize(`${emoji?.name ?? ''} ${key}`),
        payload: mode === 'reference' ? `@emoji:${key}` : `{{emoji:${key}}}`,
        image: emojiImageSource(emoji),
      })),
    };
    document.querySelector('#emoji-target').textContent = label;
    tabs.hidden = mode === 'unicode';
    codeTab.hidden = mode !== 'inline';
    category.value = '';
    codeInput.value = '';
    dialog.showModal();
    switchTab('unicode');
  }, 'smile', 'emoji-trigger quiet');
  trigger.setAttribute('aria-label', `Эмодзи — ${label}`);
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-controls', dialog.id);
  return trigger;
}

export function textEmojiPicker(input, { label, mode, emojis }) {
  return emojiPicker({ label, mode, emojis, focus: () => input.focus(), choose(value) {
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    if (input.maxLength >= 0 && input.value.length - (end - start) + value.length > input.maxLength) {
      return `Поле «${label}» вмещает до ${input.maxLength} символов.`;
    }
    input.setRangeText(value, start, end, 'end');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  } });
}
