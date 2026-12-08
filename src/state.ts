import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { removeLegacyAutoRole } from './config.js';
import type { Config } from './config.js';

type BindingKind = 'roles' | 'channels' | 'webhooks' | 'automod' | 'emojis' | 'stickers' | 'soundboard';
export interface PostState {
  webhook: string;
  messages: string[];
}

interface GuildState {
  version: 1;
  desired?: Config;
  bindings: Partial<Record<BindingKind, Record<string, string>>>;
  posts: Record<string, PostState>;
  media?: Record<string, string>;
  mediaIndex?: Record<string, string[]>;
  webhookAvatars?: Record<string, { source: string; discord: string | null }>;
  replacements: Record<string, string>;
}

export class GuildStateStore {
  readonly #locks = new Map<string, Promise<unknown>>();

  constructor(readonly directory: string) {}

  run<T>(guildId: string, operation: (ledger: Ledger) => Promise<T>): Promise<T> {
    const next = (this.#locks.get(guildId) ?? Promise.resolve()).catch(() => undefined)
      .then(async () => operation(await this.#load(guildId)));
    this.#locks.set(guildId, next);
    return next.finally(() => {
      if (this.#locks.get(guildId) === next) this.#locks.delete(guildId);
    });
  }

  async #load(guildId: string): Promise<Ledger> {
    if (!/^\d+$/.test(guildId)) throw new Error('Некорректный ID сервера.');
    const path = join(this.directory, `${guildId}.json`);
    let data: GuildState;
    try {
      const stored = JSON.parse(await readFile(path, 'utf8')) as GuildState & { autoRole?: unknown };
      if (stored.version !== 1) throw new Error('Неподдерживаемая версия локального состояния.');
      delete stored.autoRole;
      removeLegacyAutoRole(stored.desired);
      data = stored;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      data = { version: 1, bindings: {}, posts: {}, replacements: {} };
    }
    return new Ledger(data, async () => {
      await mkdir(this.directory, { recursive: true, mode: 0o700 });
      await writeFile(`${path}.tmp`, JSON.stringify(data), { mode: 0o600 });
      await rename(`${path}.tmp`, path);
    });
  }
}

export class Ledger {
  constructor(readonly data: GuildState, readonly save: () => Promise<void>) {}

  async clearServerConfig() {
    delete this.data.desired;
    for (const kind of ['roles', 'channels', 'webhooks', 'automod'] as const) delete this.data.bindings[kind];
    this.data.posts = {};
    this.data.replacements = {};
    delete this.data.media;
    delete this.data.mediaIndex;
    delete this.data.webhookAvatars;
    await this.save();
  }

  id(kind: BindingKind, key: string): string | undefined {
    return this.data.bindings[kind]?.[key];
  }

  key(kind: BindingKind, id: string): string | undefined {
    return Object.entries(this.data.bindings[kind] ?? {}).find(([, value]) => value === id)?.[0];
  }

  find<T>(kind: BindingKind, key: string, source: Iterable<T>, getId: (entry: T) => string, matches: (entry: T) => boolean): T | undefined {
    const items = Array.from(source);
    const boundId = this.id(kind, key);
    const exact = items.find((entry) => getId(entry) === boundId);
    if (exact) return exact;
    const embeddedId = key.match(/^(?:role|channel|webhook|rule|emoji|sticker|sound)-(\d{17,20})$/)?.[1];
    if (embeddedId && !this.key(kind, embeddedId) && !this.data.replacements[embeddedId]) {
      const match = items.find((entry) => getId(entry) === embeddedId && matches(entry));
      if (match) return match;
    }
    const eligible = items.filter((entry) => {
      const id = getId(entry);
      return !this.key(kind, id) && !this.data.replacements[id] && matches(entry);
    });
    if (eligible.length > 1) throw new Error(`Несколько объектов подходят под «${key}» (${kind}). Переименуйте дубликаты перед применением.`);
    return eligible[0];
  }

  async migrate(plan: readonly { kind: 'channels' | 'roles'; key: string; id: string }[], desired?: Config) {
    if (!plan.length && !desired) return;
    const bindings = { ...this.data.bindings, channels: { ...this.data.bindings.channels }, roles: { ...this.data.bindings.roles } };
    const posts = { ...this.data.posts };
    for (const { kind, key, id } of plan) {
      const previous = this.key(kind, id);
      if (previous && previous !== key) {
        delete bindings[kind][previous];
        if (kind === 'channels') {
          for (const [postKey, post] of Object.entries(posts)) {
            if (!postKey.startsWith(previous + '/')) continue;
            const target = key + postKey.slice(previous.length);
            if (Object.hasOwn(posts, target)) throw new Error(`Конфликт сохранённых постов «${target}» при миграции.`);
            posts[target] = post;
            delete posts[postKey];
          }
        }
      }
      bindings[kind][key] = id;
    }
    this.data.bindings = bindings;
    this.data.posts = posts;
    if (desired) this.data.desired = desired;
    await this.save();
  }

  async bind(kind: BindingKind, key: string, id: string, previousChannel?: string) {
    if (this.id(kind, key) === id && !previousChannel) return;
    (this.data.bindings[kind] ??= {})[key] = id;
    if (previousChannel) this.data.replacements[previousChannel] = key;
    await this.save();
  }
}
