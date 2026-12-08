export class KeyedQueue {
  readonly #locks = new Map<string, Promise<unknown>>();

  run<T>(key: string, operation: () => Promise<T>): Promise<T> {
    const next = (this.#locks.get(key) ?? Promise.resolve()).catch(() => undefined).then(operation);
    this.#locks.set(key, next);
    return next.finally(() => {
      if (this.#locks.get(key) === next) this.#locks.delete(key);
    });
  }
}
