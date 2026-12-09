import type { Config } from '../configuration/schemas/config.schema.js';
import type { BindingKind, GuildState } from './state.types.js';
import { StateRepository } from './state.repository.js';
import { KeyedQueue } from '../../infrastructure/queue/keyed-queue.js';

export class GuildStateStore {
  readonly #queue = new KeyedQueue();
  readonly #repository: StateRepository;

  constructor(directory: string) {
    this.#repository = new StateRepository(directory);
  }

  run<T>(guildId: string, operation: (ledger: Ledger) => Promise<T>): Promise<T> {
    return this.#queue.run(guildId, async () => {
      const data = await this.#repository.load(guildId);
      return operation(new Ledger(data, () => this.#repository.save(guildId, data)));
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
    delete this.data.channelAliases;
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

  find<T>(kind: BindingKind, key: string, source: Iterable<T>, getId: (entry: T) => string, matches: (entry: T) => boolean, requestedId?: string): T | undefined {
    const items = Array.from(source);
    const boundId = requestedId ?? this.id(kind, key);
    const exact = items.find((entry) => getId(entry) === boundId);
    if (exact) return exact;
    const embeddedId = key.match(/^(?:role|channel|webhook|rule|emoji|sticker|sound)-(\d{17,20})$/)?.[1];
    if (!requestedId && embeddedId && !this.key(kind, embeddedId) && !this.data.replacements[embeddedId]) {
      const match = items.find((entry) => getId(entry) === embeddedId && matches(entry));
      if (match) return match;
    }
    const eligible = items.filter((entry) => {
      const id = getId(entry);
      const owner = this.key(kind, id);
      return (owner === undefined || owner === key) && !this.data.replacements[id] && matches(entry);
    });
    if (eligible.length > 1) throw new Error(`Несколько объектов подходят под «${key}» (${kind}). Переименуйте дубликаты перед применением.`);
    return eligible[0];
  }

  async migrate(plan: readonly { kind: 'channels' | 'roles'; key: string; id: string }[], desired?: Config) {
    if (!plan.length && !desired) return;
    const bindings = { ...this.data.bindings, channels: { ...this.data.bindings.channels }, roles: { ...this.data.bindings.roles } };
    const posts = { ...this.data.posts };
    const aliases = { ...this.data.channelAliases };
    for (const { kind, key, id } of plan) {
      const previous = this.key(kind, id);
      if (previous && previous !== key) {
        delete bindings[kind][previous];
        if (kind === 'channels') {
          for (const [source, target] of Object.entries(aliases)) {
            if (target === previous) aliases[source] = key;
          }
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
    if (Object.keys(aliases).length) this.data.channelAliases = aliases;
    if (desired) this.data.desired = desired;
    await this.save();
  }

  async bind(kind: BindingKind, key: string, id: string, previousChannel?: string) {
    if (this.id(kind, key) === id && !previousChannel) return;
    (this.data.bindings[kind] ??= {})[key] = id;
    if (previousChannel) {
      this.data.replacements[previousChannel] = key;
      (this.data.channelAliases ??= {})[previousChannel] = key;
    }
    await this.save();
  }
}
