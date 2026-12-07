import { AttachmentBuilder } from 'discord.js';
import { allowedMentions } from '../../bot/report-error.js';
import type { Subcommand } from '../types.js';

export const exportCommand: Subcommand = {
  name: 'export',
  build: (sub) => sub.setName('export').setDescription('Экспортировать текущее состояние сервера Discord в YAML')
    .addBooleanOption((option) => option.setName('media').setDescription('Включить файлы и изображения в экспорт текущего состояния')),
  async execute({ interaction, builder }) {
    const media = interaction.options.getBoolean('media') ?? true;
    const buffer = await builder.export(interaction.guild, media);
    await interaction.editReply({ files: [new AttachmentBuilder(buffer, { name: `builder-${interaction.guildId}.yml` })], allowedMentions });
  },
};
