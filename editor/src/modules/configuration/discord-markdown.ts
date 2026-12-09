import MarkdownIt from 'markdown-it';
import { channelMentionPattern, createPostChannelLookup, postChannelPattern } from '../../../../src/modules/resources/channels/post-channel-references';
import { discordEmojiPattern, serverEmojiPattern } from '../../../../src/modules/resources/emojis/inline-emoji';
import { emojiImageSource } from './emoji-media';
import { record } from './schema';
import type { ConfigObject } from './schema';

const markdown = new MarkdownIt({ html: false, breaks: true, linkify: true });
markdown.validateLink = (url) => /^https?:\/\//i.test(url);
markdown.renderer.rules.image = (tokens, index) => markdown.utils.escapeHtml(tokens[index].content);
markdown.renderer.rules.discord_emoji = (tokens, index, options, _env, renderer) => renderer.renderToken(tokens, index, options);

const special = /[\n!#$%&*+\-:<=>@[\\\]^_`{|}~]/g;
markdown.inline.ruler.at('text', (state, silent) => {
  special.lastIndex = state.pos;
  const end = Math.min(special.exec(state.src)?.index ?? state.posMax, state.posMax);
  if (end === state.pos) return false;
  if (!silent) state.pending += state.src.slice(state.pos, end);
  state.pos = end;
  return true;
});

function delimiter(marker: string, type: string, tag: string): Parameters<typeof markdown.inline.ruler.before>[2] {
  return (state, silent) => {
    if (!state.src.startsWith(marker, state.pos)) return false;
    const start = state.pos + marker.length;
    const end = state.src.indexOf(marker, start);
    if (end <= start || end + marker.length > state.posMax || state.src.slice(start, end).includes('\n')) return false;
    if (!silent) {
      const open = state.push(`${type}_open`, tag, 1);
      if (type === 'spoiler') {
        open.attrSet('class', 'discord-spoiler');
        open.attrSet('tabindex', '0');
      }
      const max = state.posMax;
      state.pos = start;
      state.posMax = end;
      state.md.inline.tokenize(state);
      state.push(`${type}_close`, tag, -1);
      state.posMax = max;
    }
    state.pos = end + marker.length;
    return true;
  };
}

markdown.inline.ruler.before('emphasis', 'discord_underline', delimiter('__', 'underline', 'u'));
markdown.inline.ruler.before('emphasis', 'discord_spoiler', delimiter('||', 'spoiler', 'span'));
markdown.inline.ruler.before('autolink', 'discord_channel', (state, silent) => {
  const text = state.src.slice(state.pos, state.posMax);
  const reference = postChannelPattern.exec(text);
  const mention = channelMentionPattern.exec(text);
  const token = reference ?? mention;
  if (!token) return false;
  const lookup = state.env.channels as ReturnType<typeof createPostChannelLookup> | undefined;
  const candidates = reference && lookup?.matches(reference[1].trim());
  const channel = candidates ? (candidates.length === 1 ? candidates[0] : undefined)
    : mention && lookup?.id(mention[1]);
  if (channel && !silent) {
    const open = state.push('discord_channel_open', 'span', 1);
    open.attrSet('class', 'discord-channel-link');
    state.push('text', '', 0).content = `#${channel.name}`;
    state.push('discord_channel_close', 'span', -1);
  }
  if (!channel) return false;
  state.pos += token[0].length;
  return true;
});

markdown.inline.ruler.before('autolink', 'discord_emoji', (state, silent) => {
  const text = state.src.slice(state.pos, state.posMax);
  const server = serverEmojiPattern.exec(text);
  const custom = discordEmojiPattern.exec(text);
  const match = server ?? custom;
  if (!match) return false;
  if (!silent) {
    const key = server?.[1];
    const emojis = record(state.env.emojis);
    const emoji = key && Object.hasOwn(emojis, key) ? record(emojis[key]) : {};
    const label = `:${String(emoji.name ?? key ?? custom?.[2])}:`;
    const src = emojiImageSource(emoji, custom?.[3], !custom || Boolean(custom[1]));
    const token = state.push(src ? 'discord_emoji' : 'text', src ? 'img' : '', 0);
    token.content = label;
    if (src) {
      token.attrSet('src', src);
      token.attrSet('alt', label);
      token.attrSet('class', 'inline-emoji');
    }
  }
  state.pos += match[0].length;
  return true;
});

markdown.block.ruler.before('blockquote', 'discord_blocks', (state, start, end, silent) => {
  const line = state.src.slice(state.bMarks[start] + state.tShift[start], state.eMarks[start]);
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

export function renderDiscordMarkdown(text: string, emojis: ConfigObject, channels: ConfigObject = {}) {
  const index = createPostChannelLookup(Object.entries(channels).map(([key, spec]) => {
    const { name, id, tag } = record(spec);
    return { key, name: typeof name === 'string' ? name : key, id: typeof id === 'string' ? id : undefined,
      tag: typeof tag === 'string' ? tag : undefined };
  }));
  return markdown.render(text.slice(0, 20_000), { emojis, channels: index });
}
