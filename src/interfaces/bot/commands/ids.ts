import { AttachmentBuilder } from 'discord.js';
import { allowedMentions } from '../presenters/report-error.js';
import type { Subcommand } from '../types.js';

export const idsCommand: Subcommand = {
  name: 'ids',
  build: (sub) => sub.setName('ids').setDescription('Выгрузить Discord ID каналов и ролей в TOON'),
  async execute({ interaction, builder }) {
    const ids = await builder.exportIds(interaction.guild);
    await interaction.editReply({
      content: 'Загрузите этот файл через «Подставить ID» в редакторе Builder.',
      files: [new AttachmentBuilder(ids, { name: `builder-ids-${interaction.guildId}.toon` })],
      allowedMentions,
    });
  },
};
