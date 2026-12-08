import { unpackConfig } from './config-archive.js';
import { configExtension } from './config-formats.js';
import { fileLimit, markdownFileName } from './config.js';
import { discordEmojiPattern } from './inline-emoji.js';

interface ConfigAttachment {
  readonly name: string;
  readonly size: number;
  readonly url: string;
}

export interface ConfigAttachments {
  readonly config: ConfigAttachment;
  readonly markdown: readonly ConfigAttachment[];
}

export async function downloadConfigAttachments({ config, markdown }: ConfigAttachments) {
  const format = configExtension(config.name);
  if (new Set(markdown.map((file) => file.name)).size !== markdown.length) {
    throw new Error('Имена прикреплённых Markdown-файлов должны различаться.');
  }
  if (markdown.some((file) => !markdownFileName.test(file.name))) throw new Error('Markdown-вложения должны иметь расширение .md.');
  if (markdown.reduce((size, file) => size + file.size, config.size) > fileLimit) {
    throw new Error('Суммарный размер конфигурации и Markdown не должен превышать 8 МБ.');
  }
  const [configBytes, markdownFiles] = await Promise.all([
    discordDownload(config.url, config.size),
    Promise.all(markdown.map(async (file) => [file.name, await discordDownload(file.url, file.size)] as const)),
  ]);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  return unpackConfig(configBytes, format, new Map(markdownFiles.map(([name, bytes]) => [name, decoder.decode(bytes)])));
}

export async function discordDownload(value: string, limit = fileLimit): Promise<Buffer> {
  const url = new URL(value);
  if (url.protocol !== 'https:' || !['cdn.discordapp.com', 'media.discordapp.net'].includes(url.host)
      || url.username || url.password) throw new Error('Ожидался файл из CDN Discord.');
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000), redirect: 'error' });
  if (!response.ok) throw new Error(`Discord CDN вернул HTTP ${response.status}.`);
  return readBounded(response, limit);
}

export async function readBounded(response: Response, limit: number): Promise<Buffer> {
  if (!response.body) throw new Error('В ответе отсутствует файл.');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, length);
      length += value.length;
      if (length > limit) throw new Error('Размер файла превышает допустимый лимит.');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

export function asDataUri(mime: string, bytes: Buffer) {
  return `data:${mime};base64,${bytes.toString('base64')}`;
}

export function decodeDataUri(uri: string) {
  const separator = uri.indexOf(';base64,');
  const mime = uri.slice(5, separator);
  const bytes = Buffer.from(uri.slice(separator + 8), 'base64');
  return { mime, bytes };
}

function messageChunks(text: string, limit: number, preserveEmoji = false): string[] {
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
      if (preserveEmoji) {
        const start = text.lastIndexOf('<', end - 1);
        const emoji = start >= Math.max(offset, end - 56) ? discordEmojiPattern.exec(text.slice(start, start + 56)) : null;
        if (emoji && start + emoji[0].length > end) end = start;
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
    const prefix = open ? open.ticks + open.language + '\n' : '';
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
