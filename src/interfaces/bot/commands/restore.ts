import type { Subcommand } from '../types.js';
import { replyWithApplyReport } from '../presenters/apply-report.js';
import { withRecreate } from './options.js';

export const restoreCommand: Subcommand = {
  name: 'restore',
  mutating: true,
  build: (sub) => withRecreate(sub.setName('restore').setDescription('Повторно применить сохранённый YAML и восстановить контент')),
  async execute({ interaction, builder }) {
    const recreate = interaction.options.getBoolean('recreate') ?? false;
    await replyWithApplyReport(interaction, 'Сохранённая конфигурация применена повторно.',
      (progress) => builder.restore(interaction.guild, recreate, progress));
  },
};
