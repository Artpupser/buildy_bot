import { MessageFlags, PermissionFlagsBits } from 'discord.js';
import type { ChatInputCommandInteraction } from 'discord.js';
import { allowedMentions } from '../presenters/report-error.js';

export async function assertAdministrator(interaction: ChatInputCommandInteraction): Promise<ChatInputCommandInteraction<'cached'> | undefined> {
  if (interaction.inCachedGuild() && interaction.memberPermissions.has(PermissionFlagsBits.Administrator)) return interaction;
  await interaction.reply({ content: 'Команда доступна администратору сервера.', flags: MessageFlags.Ephemeral, allowedMentions });
}
