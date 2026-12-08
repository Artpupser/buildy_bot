import { unpackConfig } from './config.archive.js';
import { configExtension } from './config.parser.js';
import { fileLimit } from '../../shared/constants/limits.js';
import { markdownFileName } from './schemas/config.schema.js';
import { discordDownload } from '../../infrastructure/discord/adapters/cdn.js';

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
