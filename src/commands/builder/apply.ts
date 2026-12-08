import { allowedMentions } from '../../bot/report-error.js';
import type { Subcommand } from '../types.js';
import { withFiles, withRecreate } from './options.js';
import { readFiles } from './read-files.js';

export const applyCommand: Subcommand = {
  name: 'apply',
  mutating: true,
  build: (sub) => withRecreate(withFiles(sub.setName('apply').setDescription('Применить YAML к серверу'))),
  async execute({ interaction, builder }) {
    const recreate = interaction.options.getBoolean('recreate') ?? false;
    const { removed, warning } = await builder.applyAttachments(interaction.guild, readFiles(interaction), recreate);
    const content = removed ? `Конфигурация применена. Пересоздано каналов: ${removed}.` : 'Конфигурация применена.';
    await interaction.editReply({ content: warning ? `${content}\n${warning}` : content, allowedMentions });
  },
};
