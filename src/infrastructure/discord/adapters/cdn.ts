import { fileLimit } from '../../../shared/constants/limits.js';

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
