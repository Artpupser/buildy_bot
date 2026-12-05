import { addIcon } from './icons.js';
import { button, checkboxMenu, element, singleChoice } from './form-controls.js';
import { nextKey, object, referenceChoices } from './form-schema.js';
import { renderDiscordPreview } from './discord-preview.js';

const tabs = [
  ['posts', 'Посты', 'list'], ['tenor', 'GIF из Tenor', 'smile'],
  ['library', 'Медиатека', 'sticker'], ['system', 'Виртуальные системные каналы', 'server'],
];
const fileLimit = 6 * 1024 * 1024;
const formats = [
  ['Ж', 'Жирный', '**', '**'], ['К', 'Курсив', '*', '*'], ['П', 'Подчёркнутый', '__', '__'],
  ['З', 'Зачёркнутый', '~~', '~~'], ['◩', 'Спойлер', '||', '||'], ['#', 'Заголовок', '# ', '', true],
  ['>', 'Цитата', '> ', '', true], ['•', 'Список', '- ', '', true], ['</>', 'Код', '`', '`'],
  ['{ }', 'Блок кода', '```\n', '\n```', true], ['↗', 'Ссылка', '[', '](https://)'],
];

function scriptLink(label, url) {
  const link = element('a', 'external-link', label);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function assetPreview(spec) {
  if (!spec || !object(spec.source)) return;
  const src = spec.source.tenor ?? spec.source.data;
  if (typeof src !== 'string') return;
  return { src, title: spec.name || 'Медиа', audio: src.startsWith('data:audio/') };
}

function postChannelChoices(root) {
  return referenceChoices(root, 'channels-and-tags', { types: ['text', 'announcement'], tags: false });
}

function tenorPage(query) {
  const slug = query.trim().replace(/\s+/gu, '-');
  return `https://tenor.com/search/${encodeURIComponent(slug)}-gifs`;
}

export function renderStaticWorkspace(root, state, actions) {
  const { write, remove, update, rerender, error } = actions;
  const wrap = element('div', 'static-workspace');
  const nav = element('div', 'static-tabs');
  nav.setAttribute('role', 'group');
  nav.setAttribute('aria-label', 'Статический контент');
  for (const [key, label, icon] of tabs) {
    const selector = button(label, () => {
      state.tab = key;
      rerender();
    }, icon);
    selector.setAttribute('aria-pressed', String(state.tab === key));
    selector.dataset.staticTab = key;
    nav.append(selector);
  }
  wrap.append(nav);
  const surface = element('div', 'static-surface');
  wrap.append(surface);
  const channels = postChannelChoices(root);
  if (!channels.some((channel) => channel.value === state.channel)) {
    state.channel = channels.find(({ value }) => Object.keys(root.channels[value].static ?? {}).length)?.value ?? channels[0]?.value;
  }
  const posts = root.channels?.[state.channel]?.static ?? {};
  if (!Object.hasOwn(posts, state.post)) state.post = Object.keys(posts)[0];
  const postPath = ['channels', state.channel, 'static', state.post];
  const post = posts[state.post];
  const library = root['static-media'] ?? {};

  function connectPostAsset(key, source) {
    if (!post) return;
    const items = [...new Set([...(post.media ?? []), key])];
    if (items.length + (post.gifs?.length ?? 0) > 10) {
      error('В одном посте можно добавить до 10 медиа.');
      return;
    }
    update(() => {
      if (source) {
        if (!root['static-media']) write(['static-media'], {});
        write(['static-media', key], source);
      }
      write([...postPath, 'media'], items);
      state.tab = 'posts';
    }, true);
  }

  function postSelector() {
    const target = element('div', 'static-selection');
    target.append(singleChoice('Канал публикации', channels, state.channel, (key) => {
      if (!key) return;
      state.channel = key;
      state.post = undefined;
      rerender();
    }, { placeholder: 'Выберите канал', required: true }));
    const choices = Object.keys(posts).map((value) => ({
      value,
      label: posts[value].title ?? posts[value].content?.text?.trim().split('\n')[0]?.slice(0, 48) ?? value,
    })).map((entry) => ({ ...entry, label: entry.label || entry.value }));
    target.append(singleChoice('Пост', choices, state.post, (key) => {
      if (!key) return;
      state.post = key;
      rerender();
    }, { placeholder: 'Выберите пост', required: true }));
    const add = button('Новый пост', () => {
      if (!state.channel) return;
      const channel = state.channel;
      const existing = referenceChoices(root, 'webhooks', { channel })[0]?.value;
      const webhook = existing ?? nextKey(root.webhooks ?? {}, `${channel.slice(0, 52)}-posts`);
      const key = nextKey(posts, 'post');
      update(() => {
        if (!existing) {
          if (!root.webhooks) write(['webhooks'], {});
          write(['webhooks', webhook], { name: 'Публикации', channel });
        }
        if (!root.channels[channel].static) write(['channels', channel, 'static'], {});
        write(['channels', channel, 'static', key], { webhook, content: { text: '' } });
        state.post = key;
      }, true);
    }, 'plus', 'primary');
    add.disabled = !state.channel;
    target.append(add);
    return target;
  }

  function renderPosts() {
    surface.append(postSelector());
    if (!post) {
      surface.append(element('p', 'field-hint', channels.length ? 'Выберите или создайте пост.' : 'Сначала добавьте текстовый канал.'));
      return;
    }
    const grid = element('div', 'post-grid');
    const composer = element('div', 'post-composer');
    const preview = element('section', 'discord-preview');
    preview.append(element('h3', '', 'Предпросмотр'));
    const card = element('div', 'discord-message');
    const header = element('div', 'discord-message-header');
    header.append(addIcon(element('span', 'discord-avatar'), 'server'),
      element('span', '', root.webhooks?.[post.webhook]?.name ?? 'Публикации'));
    const output = element('div', 'discord-output');
    card.append(header, output);
    preview.append(card);
    const editor = element('textarea', 'discord-composer');
    editor.setAttribute('aria-label', 'Текст поста');
    editor.placeholder = 'Напишите сообщение…';
    editor.value = post.content?.text ?? '';
    const media = [
      ...(post.media ?? []).map((key) => assetPreview(library[key])).filter(Boolean),
      ...(post.gifs ?? []).map((src) => ({ src, title: 'GIF из Tenor' })),
    ];
    let frame;
    const count = element('span', 'post-length');
    function previewText() {
      count.textContent = `${editor.value.length.toLocaleString('ru')} символов`;
      renderDiscordPreview(output, editor.value, media);
    }
    function editText() {
      update(() => write([...postPath, 'content'], { text: editor.value }));
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(previewText);
    }
    const toolbar = element('div', 'composer-toolbar');
    toolbar.setAttribute('aria-label', 'Форматирование Discord');
    for (const [symbol, title, prefix, suffix, atLine] of formats) {
      const action = button(symbol, () => {
        const { selectionStart: start, selectionEnd: end, value } = editor;
        const text = value.slice(start, end);
        const first = atLine && start && value[start - 1] !== '\n' ? '\n' + prefix : prefix;
        editor.setRangeText(first + text + suffix, start, end, 'select');
        editor.setSelectionRange(start + first.length, start + first.length + text.length);
        editor.focus();
        editText();
      }, undefined, 'quiet');
      action.title = title;
      action.setAttribute('aria-label', title);
      toolbar.append(action);
    }
    const markdown = element('input');
    markdown.type = 'file';
    markdown.accept = '.md,text/markdown';
    markdown.setAttribute('aria-label', 'Загрузить Markdown в редактор');
    markdown.addEventListener('change', async () => {
      const file = markdown.files[0];
      if (!file) return;
      try {
        if (!/\.md$/i.test(file.name) || file.size > 800_000) throw new Error('Выберите файл .md до 800 КБ.');
        const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
        if (text.length > 200_000) throw new Error('Markdown превышает 200 000 символов.');
        if (!editor.isConnected) return;
        editor.value = text;
        editText();
      } catch (issue) {
        error(issue.message);
      }
    });
    composer.append(toolbar, editor, count, markdown);
    editor.maxLength = 200_000;
    editor.addEventListener('input', editText);
    if (post.content?.markdown) {
      composer.append(element('p', 'field-hint', `Пост ссылается на ${post.content.markdown}. Загрузите файл для предпросмотра или отредактируйте текст в редакторе.`));
    }
    const controls = element('div', 'post-tools');
    const webhook = singleChoice('Вебхук поста', referenceChoices(root, 'webhooks', { channel: state.channel }), post.webhook, (key) => {
      if (key) update(() => write([...postPath, 'webhook'], key), true);
    }, { required: true, placeholder: 'Вебхук поста' });
    controls.append(webhook, checkboxMenu('Вложения из медиатеки', Object.entries(library)
      .map(([value, asset]) => ({ value, label: asset.name || value })), post.media ?? [], (key, checked) => {
      const items = (post.media ?? []).filter((item) => item !== key);
      if (checked) items.push(key);
      update(() => write([...postPath, 'media'], items), true);
    }, { maximum: 10 - (post.gifs?.length ?? 0) }));
    const gifs = element('div', 'post-gifs');
    for (const [index, gif] of (post.gifs ?? []).entries()) {
      gifs.append(button(`Убрать GIF ${index + 1}`, () => update(() => {
        write([...postPath, 'gifs'], post.gifs.filter((item) => item !== gif));
      }, true), 'trash', 'quiet'));
    }
    controls.append(gifs, button('Удалить пост', () => update(() => remove(postPath), true), 'trash', 'quiet danger'));
    composer.append(controls);
    grid.append(composer, preview);
    surface.append(grid);
    previewText();
  }

  function renderTenor() {
    surface.append(postSelector());
    const searchForm = element('form', 'tenor-bar');
    const query = element('input');
    query.type = 'search';
    query.maxLength = 100;
    query.placeholder = 'Найти GIF в Tenor';
    query.setAttribute('aria-label', 'Поиск GIF в Tenor');
    query.value = state.query ?? '';
    const submit = element('button', 'primary', 'Найти GIF');
    submit.type = 'submit';
    const website = scriptLink('Открыть поиск на Tenor.com ↗', tenorPage(query.value));
    query.addEventListener('input', () => { website.href = tenorPage(query.value); });
    searchForm.append(query, submit, website);
    const results = element('div', 'tenor-results');
    const status = element('p', 'field-hint');
    status.setAttribute('role', 'status');
    function showResults(items) {
      results.replaceChildren();
      for (const item of items) {
        const card = element('article', 'tenor-card');
        const image = element('img');
        image.src = item.gif;
        image.alt = item.title;
        image.loading = 'lazy';
        const add = button('В пост', () => addGif(item), 'plus', 'quiet');
        add.disabled = !post;
        const save = button('В медиатеку', () => saveGif(item), 'folder', 'quiet');
        save.disabled = !root['system-channels']?.['static-media'];
        card.append(image, scriptLink(item.title + ' ↗', item.page), add, save);
        results.append(card);
      }
    }
    async function request(url, callback) {
      state.request?.abort();
      const controller = new AbortController();
      state.request = controller;
      status.textContent = 'Загружаем GIF…';
      try {
        const response = await fetch(url, { signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.message ?? 'Ошибка Tenor.');
        status.textContent = '';
        callback(data);
      } catch (issue) {
        if (!controller.signal.aborted) status.textContent = issue.message;
      }
    }
    function itemFor(item) {
      const existing = Object.entries(library).find(([, asset]) => asset.source?.tenor === item.gif);
      const key = existing?.[0] ?? nextKey(library, 'tenor');
      return { key, source: existing ? undefined : { name: item.title, source: { tenor: item.gif } } };
    }
    function addGif(item) {
      if (!post) return;
      if (root['system-channels']?.['static-media']) {
        const { key, source } = itemFor(item);
        connectPostAsset(key, source);
      } else {
        const items = [...new Set([...(post.gifs ?? []), item.gif])];
        if ((post.media?.length ?? 0) + items.length > 10) return error('В одном посте можно добавить до 10 медиа.');
        update(() => {
          write([...postPath, 'gifs'], items);
          state.tab = 'posts';
        }, true);
      }
    }
    function saveGif(item) {
      const { key, source } = itemFor(item);
      update(() => {
        if (source) {
          if (!root['static-media']) write(['static-media'], {});
          write(['static-media', key], source);
        }
        state.asset = key;
        state.tab = 'library';
      }, true);
    }
    searchForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const text = query.value.trim();
      if (!text) return;
      state.query = text;
      request('/api/tenor/search?q=' + encodeURIComponent(text), ({ items }) => {
        state.results = items;
        if (!items.length) status.textContent = 'Поиск не вернул GIF. Попробуйте другой запрос или откройте Tenor.com.';
        showResults(items);
      });
    });
    const importForm = element('form', 'tenor-bar');
    const address = element('input');
    address.type = 'url';
    address.maxLength = 512;
    address.placeholder = 'Ссылка на GIF или пост Tenor';
    address.setAttribute('aria-label', 'Ссылка Tenor');
    const open = element('button', 'quiet', 'Загрузить по ссылке');
    open.type = 'submit';
    importForm.append(address, open);
    importForm.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!address.value.trim()) return;
      request('/api/tenor/resolve?url=' + encodeURIComponent(address.value.trim()), ({ item }) => {
        state.results = [item, ...(state.results ?? []).filter((result) => result.gif !== item.gif)];
        showResults(state.results);
      });
    });
    surface.append(searchForm, importForm, status, results);
    showResults(state.results ?? []);
  }

  function renderLibrary() {
    const enabled = Boolean(root['system-channels']?.['static-media']);
    if (!enabled) {
      surface.append(element('p', 'field-hint', 'Назначьте текстовый канал для загрузки файлов.'),
        button('Настроить системный канал', () => { state.tab = 'system'; rerender(); }, 'server', 'primary'));
    }
    const choices = Object.entries(library).map(([value, item]) => ({ value, label: item.name || value }));
    if (!Object.hasOwn(library, state.asset)) state.asset = choices[0]?.value;
    const selection = element('div', 'static-selection');
    const file = element('input');
    file.type = 'file';
    file.accept = 'image/png,image/jpeg,image/gif,image/webp,audio/mpeg,audio/ogg,audio/wav,.ogg,.wav';
    file.setAttribute('aria-label', 'Файл для медиатеки');
    file.disabled = !enabled;
    file.addEventListener('change', () => {
      const asset = file.files[0];
      if (!asset) return;
      if (asset.size > fileLimit) return error('Файл в Base64 превышает лимит YAML.');
      const reader = new FileReader();
      reader.onerror = () => error('Не удалось прочитать файл.');
      reader.onload = () => {
        if (!file.isConnected) return;
        if (!/^data:(?:image\/(?:png|jpeg|gif|webp)|audio\/(?:mpeg|ogg|wav|x-wav));base64,/i.test(reader.result)) {
          error('Формат файла не поддерживается.');
          return;
        }
        const key = nextKey(library, 'asset');
        update(() => {
          if (!root['static-media']) write(['static-media'], {});
          write(['static-media', key], { name: asset.name.slice(0, 100), source: { data: reader.result } });
          state.asset = key;
        }, true);
      };
      reader.readAsDataURL(asset);
    });
    selection.append(singleChoice('Файл медиатеки', choices, state.asset, (key) => {
      if (key) { state.asset = key; rerender(); }
    }, { required: true, placeholder: 'Выберите файл' }), file);
    surface.append(selection);
    const spec = library[state.asset];
    if (!spec) return;
    const name = element('input');
    name.value = spec.name ?? '';
    name.maxLength = 100;
    name.setAttribute('aria-label', 'Название медиа');
    name.addEventListener('change', () => {
      if (name.value.trim()) update(() => write(['static-media', state.asset, 'name'], name.value.trim()), true);
    });
    const preview = element('div', 'discord-preview');
    renderDiscordPreview(preview, '', [assetPreview(spec)].filter(Boolean));
    const removeAsset = button('Удалить из конфига', () => {
      if (Object.values(root.channels ?? {}).some((channel) =>
        Object.values(channel?.static ?? {}).some((post) => post.media?.includes(state.asset)))) {
        error('Сначала уберите вложение из постов, где оно используется.');
        return;
      }
      update(() => remove(['static-media', state.asset]), true);
    }, 'trash', 'quiet danger');
    surface.append(name, preview, removeAsset);
  }

  function renderSystem() {
    const textChannels = referenceChoices(root, 'channels-and-tags', { types: ['text'], tags: false });
    const current = root['system-channels']?.['static-media'];
    const row = element('div', 'static-system-row');
    const label = element('span', 'field-title', 'Медиатека статических постов');
    row.append(label, singleChoice('Канал медиатеки', textChannels, current, (key) => {
      if (key) update(() => write(['system-channels', 'static-media'], key), true);
      else if (Object.keys(library).length) {
        error('Чтобы отключить канал, сначала уберите файлы из медиатеки.');
        rerender();
      } else update(() => remove(['system-channels', 'static-media']), true);
    }, { placeholder: 'Выберите текстовый канал' }));
    row.append(button('Создать #utils', () => {
      const channel = root.channels?.utils?.type === 'text' ? 'utils' : nextKey(root.channels ?? {}, 'utils');
      update(() => {
        if (!root.channels?.[channel]) write(['channels', channel], { name: channel, type: 'text' });
        write(['system-channels', 'static-media'], channel);
      }, true);
    }, 'plus', 'primary'));
    surface.append(row);
  }

  const render = { posts: renderPosts, tenor: renderTenor, library: renderLibrary, system: renderSystem };
  (render[state.tab] ?? renderPosts)();
  return wrap;
}
