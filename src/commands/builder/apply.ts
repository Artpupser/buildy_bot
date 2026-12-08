import type { Subcommand } from '../types.js';
import { replyWithApplyReport } from './apply-report.js';
import { withFiles, withRecreate } from './options.js';
import { readFiles } from './read-files.js';

export const applyCommand: Subcommand = {
  name: 'apply',
  mutating: true,
  build: (sub) => withRecreate(withFiles(sub.setName('apply').setDescription('Применить YAML к серверу'))),
  async execute({ interaction, builder }) {
    const recreate = interaction.options.getBoolean('recreate') ?? false;
    await replyWithApplyReport(interaction, 'Конфигурация применена.',
      (progress) => builder.applyAttachments(interaction.guild, readFiles(interaction), recreate, progress));
  },
};
