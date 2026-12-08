import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { removeLegacyAutoRole } from '../configuration/config.normalizer.js';
import type { GuildState } from './state.types.js';
import { writeAtomically } from '../../infrastructure/persistence/atomic-file.js';

export class StateRepository {
  constructor(private readonly directory: string) {}

  async load(guildId: string): Promise<GuildState> {
    const path = this.#path(guildId);
    try {
      const stored = JSON.parse(await readFile(path, 'utf8')) as GuildState & { autoRole?: unknown };
      if (stored.version !== 1) throw new Error('Неподдерживаемая версия локального состояния.');
      delete stored.autoRole;
      removeLegacyAutoRole(stored.desired);
      return stored;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      return { version: 1, bindings: {}, posts: {}, replacements: {} };
    }
  }

  save(guildId: string, state: GuildState) {
    return writeAtomically(this.#path(guildId), JSON.stringify(state));
  }

  #path(guildId: string) {
    if (!/^\d+$/.test(guildId)) throw new Error('Некорректный ID сервера.');
    return join(this.directory, `${guildId}.json`);
  }
}
