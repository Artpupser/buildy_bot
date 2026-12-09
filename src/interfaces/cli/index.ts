import { open, writeFile } from 'node:fs/promises';
import { Command, Option } from 'commander';
import { packConfig, unpackConfig } from '../../modules/configuration/config.archive.js';
import { fileLimit } from '../../shared/constants/limits.js';
import { configExtension, configFormats } from '../../modules/configuration/config.parser.js';
import type { ConfigFormat } from '../../modules/configuration/config.parser.js';

async function readConfig(path: string) {
  const format = configExtension(path);
  const input = await open(path);
  try {
    const buffer = Buffer.alloc(fileLimit + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await input.read(buffer, offset, buffer.length - offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    return await unpackConfig(buffer.subarray(0, offset), format, new Map());
  } finally {
    await input.close();
  }
}

const cli = new Command().name('builder-config').description('Локальные инструменты для конфигурации Discord Builder');
cli.command('validate').description('Проверить конфигурацию').argument('<file>').action(async (file: string) => {
  await readConfig(file);
  console.info('Конфигурация корректна.');
});
cli.command('convert').description('Преобразовать конфигурацию').argument('<input>').argument('<output>')
  .addOption(new Option('-f, --format <format>', 'Формат файла внутри ZIP').choices(configFormats))
  .option('--compact', 'Компактный YAML, JSON или KDL')
  .action(async (input: string, output: string, options: { format?: ConfigFormat; compact?: boolean }) => {
    const extension = configExtension(output);
    const zip = extension === 'zip';
    const format = zip ? options.format ?? 'yml' : extension;
    const bytes = packConfig(await readConfig(input), { format, zip, compact: options.compact });
    await writeFile(output, bytes, { flag: 'wx' });
  });
try {
  await cli.parseAsync();
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Не удалось обработать файл.');
  process.exitCode = 1;
}
