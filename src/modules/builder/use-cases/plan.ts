import type { Guild } from 'discord.js';
import type { BuilderEngine } from '../../../core/engine/builder.engine.js';
import type { ConfigAttachments } from '../../configuration/config.loader.js';
import { planMigrations } from '../../configuration/migrations/guild-migrations.js';
import { readGuildSnapshot } from '../../snapshots/snapshot.service.js';
import type { GuildStateStore } from '../../state/state.service.js';
import { createGuildReconciliation } from '../guild-reconciliation.js';
import { assertNoPendingReplacements } from './apply.js';
import { validateAttachments } from './validate.js';

export async function planConfig(store: GuildStateStore, engine: BuilderEngine, guild: Guild,
  attachments: ConfigAttachments, recreate: boolean) {
  const config = await validateAttachments(attachments);
  return store.run(guild.id, async (ledger) => {
    assertNoPendingReplacements(ledger.data.replacements);
    const snapshot = await readGuildSnapshot(guild);
    const migrations = planMigrations(guild.id, config, ledger, snapshot);
    const plan = engine.plan(createGuildReconciliation(guild, config, ledger, recreate));
    return { stages: plan.stages, migrations: migrations.length };
  });
}
