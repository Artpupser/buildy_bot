export type ApplyStage = {
  label: string;
  status: 'pending' | 'running' | 'done' | 'skipped' | 'failed';
  detail?: string;
};

export const inputStage = 'Загрузка и проверка конфигурации';
export const migrationStage = 'Миграция каналов и ролей';
export const inspectionStage = 'Чтение настроек Discord';
export const restoreStage = 'Проверка сохранённой конфигурации';

export class ApplyProgress {
  readonly #stages = new Map<string, ApplyStage>();

  constructor(private readonly onStart?: (stages: readonly ApplyStage[]) => Promise<void>) {}

  get stages(): readonly ApplyStage[] {
    return [...this.#stages.values()];
  }

  plan(labels: readonly string[]) {
    for (const label of labels) {
      if (!this.#stages.has(label)) this.#stages.set(label, { label, status: 'pending' });
    }
  }

  async run<T>(label: string, operation: () => T | Promise<T>, skipped?: (result: T) => string | undefined): Promise<T> {
    this.#stages.set(label, { label, status: 'running' });
    await this.onStart?.(this.stages);
    try {
      const result = await operation();
      const detail = skipped?.(result);
      this.#stages.set(label, { label, status: detail ? 'skipped' : 'done', detail });
      return result;
    } catch (error) {
      this.#stages.set(label, { label, status: 'failed' });
      throw error;
    }
  }
}
