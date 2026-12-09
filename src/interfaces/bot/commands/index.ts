import { assertAdministrator } from '../preconditions/admin-precondition.js';
import { InteractionContextType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { allowedMentions, reportError } from '../presenters/report-error.js';
import type { CommandGroup } from '../types.js';
import { applyCommand } from './apply.js';
import { idsCommand } from './ids.js';
import { exportCommand } from './export.js';
import { exportSavedCommand } from './export-saved.js';
import { planCommand } from './plan.js';
import { resetCommand } from './reset.js';
import { restoreCommand } from './restore.js';
import { validateCommand } from './validate.js';

const subcommands = [applyCommand, planCommand, validateCommand, restoreCommand, exportCommand, exportSavedCommand, idsCommand, resetCommand];
export function configureBuilderDefinition(definition: SlashCommandBuilder, guildScoped = false) {
  definition
    .setName('builder').setDescription('Управление конфигурацией сервера')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);
  if (!guildScoped) definition.setContexts(InteractionContextType.Guild);
  for (const command of subcommands) definition.addSubcommand(command.build);
  return definition;
}

export const builderCommand: CommandGroup = {
  definition: configureBuilderDefinition(new SlashCommandBuilder()),
  async execute(interaction, builder) {
    const guildInteraction = await assertAdministrator(interaction);
    if (!guildInteraction) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const name = interaction.options.getSubcommand();
    const command = subcommands.find((subcommand) => subcommand.name === name);
    try {
      if (!command) throw new Error('Неизвестная подкоманда Builder.');
      await command.execute({ interaction: guildInteraction, builder });
    } catch (error) {
      const partial = command?.mutating ? '\nЕсли Discord успел применить часть изменений, повторите /builder restore.' : '';
      await interaction.editReply({ content: reportError(error).slice(0, 1700) + partial, allowedMentions });
    }
  },
};
