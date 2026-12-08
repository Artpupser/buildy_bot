import { allowedMentions } from '../../bot/report-error.js';
import type { Subcommand } from '../types.js';
import { withRecreate } from './options.js';

export const restoreCommand: Subcommand = {
  name: 'restore',
  mutating: true,
  build: (sub) => withRecreate(sub.setName('restore').setDescription('Повторно применить сохранённый YAML и восстановить контент')),
  async execute({ interaction, builder }) {
    const { warning } = await builder.restore(interaction.guild, interaction.options.getBoolean('recreate') ?? false);
    const content = 'Сохранённая конфигурация применена повторно.';
    await interaction.editReply({ content: warning ? `${content}\n${warning}` : content, allowedMentions });
  },
};
