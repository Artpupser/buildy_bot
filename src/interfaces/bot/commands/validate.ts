import { allowedMentions } from '../presenters/report-error.js';
import type { Subcommand } from '../types.js';
import { withFiles } from './options.js';
import { readFiles } from './read-files.js';

export const validateCommand: Subcommand = {
  name: 'validate',
  build: (sub) => withFiles(sub.setName('validate').setDescription('Проверить конфигурацию и ссылки на файлы')),
  async execute({ interaction, builder }) {
    await builder.validateAttachments(readFiles(interaction));
    await interaction.editReply({ content: 'Конфигурация и ссылки на файлы прошли проверку.', allowedMentions });
  },
};
