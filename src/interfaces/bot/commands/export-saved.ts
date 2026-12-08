import { AttachmentBuilder } from 'discord.js';
import { allowedMentions } from '../presenters/report-error.js';
import type { Subcommand } from '../types.js';
import { readExportFormat, withExportFormat } from './export-options.js';

export const exportSavedCommand: Subcommand = {
  name: 'export-saved',
  build: (sub) => withExportFormat(sub.setName('export-saved').setDescription('Скачать последнюю сохранённую конфигурацию Builder')),
  async execute({ interaction, builder }) {
    const options = readExportFormat(interaction);
    const buffer = await builder.exportSaved(interaction.guildId, options);
    const file = new AttachmentBuilder(buffer, { name: `builder-${interaction.guildId}-saved.${options.extension}` });
    await interaction.editReply({ files: [file], allowedMentions });
  },
};
