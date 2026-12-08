import { configSchema } from './schemas/config.schema.js';
import type { Config } from './schemas/config.schema.js';
import { removeLegacyAutoRole } from './config.normalizer.js';

export function validateConfigValue(value: unknown): Config {
  removeLegacyAutoRole(value);
  const result = configSchema.safeParse(value);
  if (!result.success) {
    throw new Error(result.error.issues.slice(0, 8).map((issue) =>
      `${issue.path.join('.') || 'Конфигурация'} — ${issue.message}`).join('\n'));
  }
  return result.data;
}
