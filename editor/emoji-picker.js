import { addIcon } from './icons.js';
import { button, element, singleChoice } from './form-controls.js';
import { discordEmojiPattern } from '/assets/inline-emoji.js';

const common = [
  ['😀', 'Улыбка'], ['😂', 'Смех'], ['❤️', 'Сердце'], ['👍', 'Нравится'], ['🎉', 'Праздник'],
  ['🔥', 'Огонь'], ['✨', 'Искры'], ['✅', 'Готово'], ['👋', 'Привет'], ['🚀', 'Ракета'],
  ['📌', 'Булавка'], ['⭐', 'Звезда'], ['📢', 'Объявление'], ['💬', 'Сообщение'],
];
const graphemes = new Intl.Segmenter();

export function emojiPicker({ label, mode = 'unicode', emojis = {}, choose, onError }) {
  const menu = element('details', 'emoji-picker');
  const summary = addIcon(element('summary', '', 'Эмодзи'), 'smile');
  summary.setAttribute('aria-label', `Эмодзи — ${label}`);
  const options = element('div', 'emoji-options');
  const unicode = element('div', 'emoji-picker-row');
  for (const [value, name] of common) {
    const action = button(value, () => choose(value), undefined, 'quiet');
    action.title = name;
    action.setAttribute('aria-label', name);
    unicode.append(action);
  }
  options.append(unicode);

  const custom = element('input');
  custom.type = 'text';
  custom.maxLength = 100;
  custom.placeholder = mode === 'inline' ? 'Unicode или код Discord' : 'Вставьте Unicode-эмодзи';
  custom.setAttribute('aria-label', `Вставка эмодзи — ${label}`);
  const insert = () => {
    const value = custom.value.trim();
    const unicode = /^[\p{Emoji}\p{Emoji_Component}\uFE0F\u200D]+$/u.test(value)
      && /[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3]/u.test(value)
      && (mode !== 'reference' || [...graphemes.segment(value)].length === 1);
    const discord = mode === 'inline' && discordEmojiPattern.exec(value)?.[0] === value;
    if (!unicode && !discord) {
      onError(mode === 'inline' ? 'Вставьте Unicode-эмодзи или код <:имя:ID> / <a:имя:ID>.' : 'Вставьте Unicode-эмодзи.');
      return;
    }
    if (choose(value) !== false) custom.value = '';
  };
  custom.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    insert();
  });
  const row = element('div', 'emoji-picker-row');
  row.append(custom, button('Вставить', insert, undefined, 'quiet'));
  options.append(row);

  if (mode !== 'unicode') {
    const choices = Object.entries(emojis ?? {}).map(([value, emoji]) => ({
      value, label: emoji?.name || value,
    }));
    const server = singleChoice('Эмодзи сервера', choices, '', (key) => {
      if (key) choose(mode === 'reference' ? `@emoji:${key}` : `{{emoji:${key}}}`);
      server.value = '';
    }, { placeholder: 'Выбрать эмодзи сервера', required: true });
    server.disabled = !choices.length;
    options.append(server);
  }
  menu.append(summary, options);
  return menu;
}

export function textEmojiPicker(input, { label, mode, emojis, onError }) {
  return emojiPicker({ label, mode, emojis, onError, choose(value) {
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    if (input.maxLength >= 0 && input.value.length - (end - start) + value.length > input.maxLength) {
      onError(`Поле «${label}» вмещает до ${input.maxLength} символов.`);
      return false;
    }
    input.setRangeText(value, start, end, 'end');
    input.focus();
    input.dispatchEvent(new Event('input', { bubbles: true }));
  } });
}
