import { fileLimit } from './config.js';

export async function discordDownload(value: string, limit = fileLimit): Promise<Buffer> {
  const url = new URL(value);
  if (url.protocol !== 'https:' || !['cdn.discordapp.com', 'media.discordapp.net'].includes(url.host)
      || url.username || url.password) throw new Error('Ожидался файл из CDN Discord.');
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000), redirect: 'error' });
  if (!response.ok || !response.body) throw new Error(`Discord CDN вернул HTTP ${response.status}.`);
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

export function splitMessage(text: string): string[] {
  const messages = [];
  let offset = 0;
  while (offset < text.length) {
    let end = Math.min(offset + 2000, text.length);
    if (end < text.length) {
      const lineEnd = text.lastIndexOf('\n', end - 1);
      const space = text.lastIndexOf(' ', end - 1);
      if (lineEnd >= offset + 1000) end = lineEnd + 1;
      else if (space >= offset + 1000) end = space + 1;
      else if ((text.charCodeAt(end) & 0xfc00) === 0xdc00) end--;
    }
    const message = text.slice(offset, end);
    messages.push(message.trim() ? message : '\u200b');
    offset = end;
  }
  return messages;
}
