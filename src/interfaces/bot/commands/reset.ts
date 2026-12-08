import { allowedMentions, reportError } from '../presenters/report-error.js';
import type { Subcommand } from '../types.js';

const confirmation = 'УДАЛИТЬ';

export const resetCommand: Subcommand = {
  name: 'reset',
  build: (sub) => sub.setName('reset').setDescription('Безвозвратно удалить каналы, роли и сбросить настройки сервера')
    .addStringOption((option) => option.setName('confirm').setDescription('Для подтверждения введите УДАЛИТЬ').setRequired(true)),
  async execute({ interaction, builder }) {
    if (interaction.user.id !== interaction.guild.ownerId) throw new Error('Очистку может запустить только владелец сервера.');
    if (interaction.options.getString('confirm', true).trim() !== confirmation) {
      throw new Error('Для безвозвратной очистки введите confirm:УДАЛИТЬ.');
    }
    await interaction.editReply({
      content: 'Очистка началась. Текущий канал удаляется последним, поэтому итоговый ответ может исчезнуть.',
      allowedMentions,
    });
    const originChannel = interaction.channel?.isThread()
      ? interaction.channel.parentId ?? interaction.channelId : interaction.channelId;
    try {
      const result = await builder.reset(interaction.guild, originChannel);
      const protectedRoles = result.protectedRoles ? ` Защищённых ролей сохранено: ${result.protectedRoles}.` : '';
      await interaction.editReply({
        content: `Настройки сброшены. Удалено каналов: ${result.channels}, ролей: ${result.roles}.${protectedRoles}`,
        allowedMentions,
      });
    } catch (error) {
      await interaction.editReply({
        content: reportError(error).slice(0, 1700) + '\nЧтобы завершить частичную очистку, повторите /builder reset.',
        allowedMentions,
      });
    }
  },
};
