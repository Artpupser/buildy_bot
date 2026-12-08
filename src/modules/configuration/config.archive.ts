import { zipSync } from 'fflate';
import { fromBufferPromise } from 'yauzl';
import { fileLimit } from '../../shared/constants/limits.js';
import { markdownFileName } from './schemas/config.schema.js';
import { materializeConfig } from './config.normalizer.js';
import type { Config } from './schemas/config.schema.js';
import { configExtension, parseConfig, serializeConfig } from './config.parser.js';
import type { ConfigFormat } from './config.parser.js';

const decoder = new TextDecoder('utf-8', { fatal: true });

export interface ExportOptions {
  format?: ConfigFormat;
  compact?: boolean;
  zip?: boolean;
}

export function packConfig(config: Config, { format = 'yml', compact, zip }: ExportOptions = {}) {
  const bytes = serializeConfig(config, format, compact);
  if (!zip) return bytes;
  const archive = Buffer.from(zipSync({ [`builder.${format}`]: bytes }, { level: 6 }));
  if (archive.length > fileLimit) throw new Error('ZIP превышает 8 МиБ.');
  return archive;
}

export async function unpackConfig(bytes: Buffer, format: ConfigFormat | 'zip', attachments?: ReadonlyMap<string, string>) {
  const markdown = new Map(attachments);
  let total = Array.from(markdown.values()).reduce((size, text) => size + Buffer.byteLength(text), 0);
  if (bytes.length > fileLimit - total) throw new Error('Файлы превышают суммарный лимит 8 МиБ.');
  if (format !== 'zip') return materializeConfig(parseConfig(decoder.decode(bytes), format), attachments);
  const archive = await fromBufferPromise(bytes, { validateEntrySizes: true, strictFileNames: true });
  let config: Config | undefined;
  try {
    if (archive.entryCount > 32) throw new Error('В ZIP может быть до 32 файлов.');
    for await (const entry of archive.eachEntry()) {
      const name = entry.fileName;
      if (!/^[^/\\\p{Cc}]{1,128}$/u.test(name) || name === '.' || name === '..' || entry.isEncrypted()) {
        throw new Error('ZIP должен содержать обычные файлы в корне архива.');
      }
      if (entry.uncompressedSize > fileLimit - total) throw new Error('Распакованные файлы превышают 8 МиБ.');
      const chunks: Buffer[] = [];
      const stream = await archive.openReadStreamPromise(entry);
      for await (const chunk of stream as AsyncIterable<Buffer>) {
        total += chunk.length;
        if (total > fileLimit) throw new Error('Распакованные файлы превышают 8 МиБ.');
        chunks.push(chunk);
      }
      const source = decoder.decode(Buffer.concat(chunks));
      if (markdownFileName.test(name)) {
        if (markdown.has(name)) throw new Error(`Повторяется Markdown-файл «${name}».`);
        markdown.set(name, source);
      } else {
        const inner = configExtension(name);
        if (inner === 'zip' || config) throw new Error('ZIP должен содержать ровно один файл конфигурации.');
        config = parseConfig(source, inner);
      }
    }
  } finally {
    archive.close();
  }
  if (!config) throw new Error('В ZIP отсутствует файл конфигурации.');
  return materializeConfig(config, markdown);
}
