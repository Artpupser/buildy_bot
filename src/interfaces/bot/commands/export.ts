import { AttachmentBuilder } from 'discord.js';
import { allowedMentions } from '../presenters/report-error.js';
import type { Subcommand } from '../types.js';
import { readExportFormat, withExportFormat } from './export-options.js';

export const exportCommand: Subcommand = {
  name: 'export',
  build: (sub) => withExportFormat(sub.setName('export').setDescription('Экспортировать текущее состояние сервера Discord')
    .addBooleanOption((option) => option.setName('media').setDescription('Включить файлы и изображения в экспорт текущего состояния'))),
  async execute({ interaction, builder }) {
    const media = interaction.options.getBoolean('media') ?? true;
    const options = readExportFormat(interaction);
    const buffer = await builder.export(interaction.guild, media, options);
    await interaction.editReply({ files: [new AttachmentBuilder(buffer, { name: `builder-${interaction.guildId}.${options.extension}` })], allowedMentions });
  },
};
