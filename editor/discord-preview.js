import MarkdownIt from '/assets/markdown-it.js';
import { object } from './form-schema.js';
import { element } from './form-controls.js';
import { splitPostMedia } from '/assets/post-layout.js';
import { discordEmojiPattern, serverEmojiPattern } from '/assets/inline-emoji.js';

const markdown = new MarkdownIt({ html: false, breaks: true, linkify: true });
markdown.validateLink = (url) => /^https?:\/\//i.test(url);
markdown.renderer.rules.image = (tokens, index) => {
  const token = tokens[index];
  return markdown.utils.escapeHtml(token.content || 'Изображение');
};

const terminator = /[\n!#$%&*+\-:<=>@\[\\\]^_`{|}~]/g;
markdown.inline.ruler.at('text', (state, silent) => {
  terminator.lastIndex = state.pos;
  const next = terminator.exec(state.src)?.index ?? state.posMax;
  const end = Math.min(next, state.posMax);
  if (end === state.pos) return false;
  if (!silent) state.pending += state.src.slice(state.pos, end);
  state.pos = end;
  return true;
});

function delimiter(marker, type, tag) {
  return (state, silent) => {
    const start = state.pos;
    if (!state.src.startsWith(marker, start)) return false;
    const end = state.src.indexOf(marker, start + marker.length);
    if (end <= start + marker.length || end + marker.length > state.posMax
        || state.src.slice(start + marker.length, end).includes('\n')) return false;
    if (silent) { state.pos = end + marker.length; return true; }
    const open = state.push(`${type}_open`, tag, 1);
    if (type === 'spoiler') {
      open.attrSet('class', 'discord-spoiler');
      open.attrSet('tabindex', '0');
      open.attrSet('role', 'button');
      open.attrSet('aria-label', 'Показать спойлер');
    }
    const max = state.posMax;
    state.pos = start + marker.length;
    state.posMax = end;
    state.md.inline.tokenize(state);
    state.push(`${type}_close`, tag, -1);
    state.posMax = max;
    state.pos = end + marker.length;
    return true;
  };
}

markdown.inline.ruler.before('emphasis', 'discord_underline', delimiter('__', 'underline', 'u'));
markdown.inline.ruler.before('emphasis', 'discord_spoiler', delimiter('||', 'spoiler', 'span'));
export function emojiImageSource(emoji, id = emoji?.['preview-id'], animated = true) {
  const data = emoji?.image;
  if (typeof data === 'string' && /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(data)) return data;
  if (/^\d{17,20}$/.test(id)) return `https://cdn.discordapp.com/emojis/${id}.webp?size=48${animated ? '&animated=true' : ''}`;
}

markdown.inline.ruler.before('autolink', 'discord_emoji', (state, silent) => {
  const text = state.src.slice(state.pos, state.posMax);
  const server = serverEmojiPattern.exec(text);
  const custom = discordEmojiPattern.exec(text);
  const match = server ?? custom;
  if (!match) return false;
  if (!silent) {
    const emoji = server && Object.hasOwn(state.env.emojis, server[1]) ? state.env.emojis[server[1]] : undefined;
    const label = ':' + (emoji?.name || server?.[1] || custom[2]) + ':';
    const source = emojiImageSource(emoji, custom?.[3], !custom || Boolean(custom[1]));
    const token = state.push(source ? 'discord_emoji' : 'text', source ? 'img' : '', 0);
    token.content = label;
    if (source) {
      token.attrSet('src', source);
      token.attrSet('class', 'discord-emoji');
      token.attrSet('alt', label);
      token.attrSet('title', label);
    }
  }
  state.pos += match[0].length;
  return true;
});
markdown.block.ruler.before('blockquote', 'discord_blocks', (state, start, end, silent) => {
  const from = state.bMarks[start] + state.tShift[start];
  const line = state.src.slice(from, state.eMarks[start]);
  const subtext = line.startsWith('-# ');
  const quote = line.startsWith('>>> ');
  if (!subtext && !quote) return false;
  if (silent) return true;
  const tag = subtext ? 'p' : 'blockquote';
  const open = state.push('discord_block_open', tag, 1);
  if (subtext) open.attrSet('class', 'discord-subtext');
  const inline = state.push('inline', '', 0);
  inline.content = state.getLines(start, quote ? end : start + 1, state.blkIndent, false).slice(subtext ? 3 : 4);
  inline.children = [];
  state.push('discord_block_close', tag, -1);
  state.line = quote ? end : start + 1;
  return true;
}, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });

export function assetPreview(spec) {
  if (!spec || !object(spec.source)) return;
  const src = spec.source.tenor ?? spec.source.data;
  if (typeof src !== 'string') return;
  return { src, title: spec.name || 'Медиа', audio: src.startsWith('data:audio/') };
}

export function postMediaPreview(post, library = {}) {
  return [
    ...(Array.isArray(post.media) ? post.media.map((key) => assetPreview(library?.[key])).filter(Boolean) : []),
    ...(Array.isArray(post.gifs) ? post.gifs.filter((src) => typeof src === 'string').map((src) => ({ src, title: 'GIF из Tenor' })) : []),
  ];
}

export function renderDiscordPreview(target, text, media = [], emojis = {}, placement) {
  const body = element('div', 'discord-markdown');
  if (text.trim()) body.innerHTML = markdown.render(text, { emojis: emojis ?? {} });
  else if (!media.length) body.append(element('p', 'field-hint', 'Добавьте текст или медиа, чтобы увидеть пост.'));
  for (const link of body.querySelectorAll('a')) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  for (const emoji of body.querySelectorAll('.discord-emoji')) {
    emoji.addEventListener('error', () => emoji.replaceWith(emoji.alt), { once: true });
  }
  for (const spoiler of body.querySelectorAll('.discord-spoiler')) {
    const reveal = () => {
      spoiler.classList.toggle('is-open');
      spoiler.setAttribute('aria-label', spoiler.classList.contains('is-open') ? 'Скрыть спойлер' : 'Показать спойлер');
    };
    spoiler.addEventListener('click', reveal);
    spoiler.addEventListener('keydown', (event) => {
      if ([' ', 'Enter'].includes(event.key)) {
        event.preventDefault();
        reveal();
      }
    });
  }
  const { above, thumbnail, below } = splitPostMedia(media, placement, (item) => !item.audio);
  target.replaceChildren();
  if (above.length) target.append(mediaGrid(above));
  if (thumbnail) {
    const row = element('div', 'discord-thumbnail-row');
    row.append(body, mediaGrid([thumbnail]));
    target.append(row);
  } else target.append(body);
  if (below.length) target.append(mediaGrid(below));
}

function mediaGrid(media) {
  const grid = element('div', 'discord-media');
  for (const item of media) {
    const card = element('figure');
    if (item.src) {
      const node = element(item.audio ? 'audio' : 'img');
      node.src = item.src;
      if (item.audio) {
        node.controls = true;
        node.preload = 'none';
      } else {
        node.alt = item.title;
        node.loading = 'lazy';
      }
      card.append(node);
    }
    card.append(element('figcaption', '', item.title));
    grid.append(card);
  }
  return grid;
}

export function webhookAvatar(avatar, fallback) {
  if (typeof avatar !== 'string' || !/^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+=*$/.test(avatar)) return fallback;
  const image = element('img', 'discord-avatar');
  image.src = avatar;
  image.alt = '';
  return image;
}
