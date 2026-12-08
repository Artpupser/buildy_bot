import type { Guild } from 'discord.js';
import { restoreStage } from '../../../core/types/apply-progress.js';
import type { ApplyProgress } from '../../../core/types/apply-progress.js';
import type { BuilderEngine } from '../../../core/engine/builder.engine.js';
import { configSchema } from '../../configuration/schemas/config.schema.js';
import { materializeConfig } from '../../configuration/config.normalizer.js';
import type { GuildStateStore } from '../../state/state.service.js';
import { createGuildReconciliation } from '../guild-reconciliation.js';

export function restoreConfig(store: GuildStateStore, engine: BuilderEngine, guild: Guild, recreate: boolean, progress: ApplyProgress) {
  return store.run(guild.id, async (ledger) => {
    const config = await progress.run(restoreStage, () => {
      if (!ledger.data.desired) throw new Error('Для этого сервера ещё нет сохранённой конфигурации.');
      const parsed = configSchema.safeParse(ledger.data.desired);
      if (!parsed.success) throw new Error('Сохранённый YAML использует старый формат. Загрузите конфигурацию с разрешениями −1, 0 и 1.');
      return materializeConfig(parsed.data, new Map());
    });
    return engine.apply(createGuildReconciliation(guild, config, ledger, recreate), progress);
  });
}
