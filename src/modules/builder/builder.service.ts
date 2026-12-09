import type { Guild } from 'discord.js';
import { ApplyProgress } from '../../core/types/apply-progress.js';
import { BuilderEngine } from '../../core/engine/builder.engine.js';
import type { ExportOptions } from '../configuration/config.archive.js';
import type { Config } from '../configuration/schemas/config.schema.js';
import type { ConfigAttachments } from '../configuration/config.loader.js';
import { GuildStateStore } from '../state/state.service.js';
import { resetConfig } from './use-cases/reset.js';
import { applyAttachments, applyConfig } from './use-cases/apply.js';
import { planConfig } from './use-cases/plan.js';
import { exportConfig, exportIdMap, exportSavedConfig } from './use-cases/export.js';
import { restoreConfig } from './use-cases/restore.js';
import { validateAttachments, validateSource } from './use-cases/validate.js';

export class Builder {
  readonly #store: GuildStateStore;
  readonly #engine = new BuilderEngine();

  constructor(directory: string) {
    this.#store = new GuildStateStore(directory);
  }

  validate(source: string, markdown: ReadonlyMap<string, string>) {
    return validateSource(source, markdown);
  }

  validateAttachments(attachments: ConfigAttachments) {
    return validateAttachments(attachments);
  }

  plan(guild: Guild, attachments: ConfigAttachments, recreate: boolean) {
    return planConfig(this.#store, this.#engine, guild, attachments, recreate);
  }

  applyAttachments(guild: Guild, attachments: ConfigAttachments, recreate: boolean, progress = new ApplyProgress()) {
    return applyAttachments(this.#store, this.#engine, guild, attachments, recreate, progress);
  }

  apply(guild: Guild, config: Config, recreate: boolean, progress = new ApplyProgress()) {
    return applyConfig(this.#store, this.#engine, guild, config, recreate, progress);
  }

  restore(guild: Guild, recreate: boolean, progress = new ApplyProgress()) {
    return restoreConfig(this.#store, this.#engine, guild, recreate, progress);
  }

  reset(guild: Guild, originChannel: string) {
    return resetConfig(this.#store, guild, originChannel);
  }

  export(guild: Guild, media: boolean, options?: ExportOptions) {
    return exportConfig(this.#store, guild, media, options);
  }

  exportIds(guild: Guild) {
    return exportIdMap(guild);
  }

  exportSaved(guildId: string, options?: ExportOptions) {
    return exportSavedConfig(this.#store, guildId, options);
  }
}
