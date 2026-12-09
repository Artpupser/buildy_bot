import { parseConfigValue, serializeConfigValue } from '../../shared/utils/config-codec.js';
import { configFileExtensions, configFormats } from '../../shared/constants/config-formats.js';
import type { ConfigFormat } from '../../shared/constants/config-formats.js';
import { fileLimit } from '../../shared/constants/limits.js';
import { validateConfigValue } from './config.validator.js';
import type { Config } from './schemas/config.schema.js';

export { configFormats };
export type { ConfigFormat };
export const configMime = {
  yml: 'application/yaml', json: 'application/json', toml: 'application/toml',
  toon: 'text/toon', kdl: 'application/kdl', zip: 'application/zip',
};

export function configExtension(name: string): ConfigFormat | 'zip' {
  const extension = name.split('.').at(-1)?.toLowerCase();
  if (extension === 'yaml') return 'yml';
  if (extension === 'zip') return 'zip';
  const format = configFormats.find((value) => value === extension);
  if (format) return format;
  throw new Error(`Поддерживаются файлы ${configFileExtensions.map((value) => `.${value}`).join(', ')}.`);
}

export function parseConfig(source: string, format: ConfigFormat = 'yml'): Config {
  if (Buffer.byteLength(source) > fileLimit) throw new Error('Конфигурация превышает 8 МиБ.');
  return validateConfigValue(parseConfigValue(source, format));
}

export function serializeConfig(config: Config, format: ConfigFormat = 'yml', compact = false): Buffer {
  const content = serializeConfigValue(config, format, compact);
  const result = Buffer.from(content);
  if (result.length > fileLimit) throw new Error('Экспорт превышает 8 МиБ. Исключите медиа или выберите компактный формат.');
  return result;
}
