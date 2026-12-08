import type { Guild } from 'discord.js';
import { inputStage } from '../../../core/types/apply-progress.js';
import type { ApplyProgress } from '../../../core/types/apply-progress.js';
import type { BuilderEngine } from '../../../core/engine/builder.engine.js';
import type { Config } from '../../configuration/schemas/config.schema.js';
import type { ConfigAttachments } from '../../configuration/config.loader.js';
import type { GuildStateStore } from '../../state/state.service.js';
import { createGuildReconciliation } from '../guild-reconciliation.js';
import { validateAttachments } from './validate.js';

export function assertNoPendingReplacements(replacements: Record<string, string>) {
  if (Object.keys(replacements).length) {
    throw new Error('Восстановите предыдущую операцию через /builder restore recreate:true перед загрузкой новой конфигурации.');
  }
}

export function applyConfig(store: GuildStateStore, engine: BuilderEngine, guild: Guild,
  config: Config, recreate: boolean, progress: ApplyProgress) {
  return store.run(guild.id, (ledger) => {
    assertNoPendingReplacements(ledger.data.replacements);
    return engine.apply(createGuildReconciliation(guild, config, ledger, recreate, true), progress);
  });
}

export async function applyAttachments(store: GuildStateStore, engine: BuilderEngine, guild: Guild,
  attachments: ConfigAttachments, recreate: boolean, progress: ApplyProgress) {
  const config = await progress.run(inputStage, () => validateAttachments(attachments));
  return applyConfig(store, engine, guild, config, recreate, progress);
}
