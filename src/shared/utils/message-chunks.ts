import { channelMentionPattern } from '../../modules/resources/channels/post-channel-references.js';
import { discordEmojiPattern } from '../../modules/resources/emojis/inline-emoji.js';

function messageChunks(text: string, limit: number, preserveMentions = false): string[] {
  const messages = [];
  let offset = 0;
  while (offset < text.length) {
    let end = Math.min(offset + limit, text.length);
    if (end < text.length) {
      const lineEnd = text.lastIndexOf('\n', end - 1);
      const space = text.lastIndexOf(' ', end - 1);
      if (lineEnd >= offset + Math.floor(limit / 2)) end = lineEnd + 1;
      else if (space >= offset + Math.floor(limit / 2)) end = space + 1;
      else if ((text.charCodeAt(end) & 0xfc00) === 0xdc00) end--;
      if (preserveMentions) {
        const start = text.lastIndexOf('<', end - 1);
        const fragment = start >= Math.max(offset, end - 56) ? text.slice(start, start + 56) : '';
        const match = discordEmojiPattern.exec(fragment) ?? channelMentionPattern.exec(fragment);
        if (match && start + match[0].length > end) end = start;
      }
    }
    const message = text.slice(offset, end);
    messages.push(message);
    offset = end;
  }
  return messages;
}

export function splitMessage(text: string): string[] {
  return messageChunks(text, 2000).map((part) => part.trim() ? part : '\u200b');
}

export function splitDiscordMessage(text: string): string[] {
  if (text.length <= 2000) return splitMessage(text);
  const markers = [...text.matchAll(/^ {0,3}(`{3,16})([^`\r\n]{0,48})\r?$/gm)];
  if (!markers.length) return messageChunks(text, 2000, true).map((part) => part.trim() ? part : '\u200b');
  let open: { ticks: string; language: string } | undefined;
  let index = 0;
  let offset = 0;
  return messageChunks(text, 1900, true).map((part) => {
    const prefix = open ? `${open.ticks}${open.language}\n` : '';
    offset += part.length;
    while (index < markers.length) {
      const match = markers[index];
      if (!match || match.index + match[0].length > offset) break;
      index++;
      const ticks = match[1] ?? '';
      const language = match[2]?.trim() ?? '';
      if (!open) open = { ticks, language };
      else if (!language && ticks.length >= open.ticks.length) open = undefined;
    }
    const suffix = open ? (part.endsWith('\n') ? '' : '\n') + open.ticks : '';
    const message = prefix + part + suffix;
    return message.trim() ? message : '\u200b';
  });
}
