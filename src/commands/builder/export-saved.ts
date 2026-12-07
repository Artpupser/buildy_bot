import { AttachmentBuilder } from 'discord.js';
import { allowedMentions } from '../../bot/report-error.js';
import type { Subcommand } from '../types.js';

export const exportSavedCommand: Subcommand = {
  name: 'export-saved',
  build: (sub) => sub.setName('export-saved').setDescription('Скачать последний применённый YAML из хранилища Builder'),
  async execute({ interaction, builder }) {
    const buffer = await builder.exportSaved(interaction.guildId);
    const file = new AttachmentBuilder(buffer, { name: `builder-${interaction.guildId}-saved.yml` });
    await interaction.editReply({ files: [file], allowedMentions });
  },
};
