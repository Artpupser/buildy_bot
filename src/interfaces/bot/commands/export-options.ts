import type { ChatInputCommandInteraction, SlashCommandSubcommandBuilder } from 'discord.js';
import { configFormats } from '../../../modules/configuration/config.parser.js';

export function withExportFormat(command: SlashCommandSubcommandBuilder) {
  return command.addStringOption((option) => option.setName('format').setDescription('Формат файла конфигурации')
    .addChoices(...configFormats.map((value) => ({ name: value.toUpperCase(), value }))))
    .addBooleanOption((option) => option.setName('compact').setDescription('Компактный YAML, JSON или KDL'))
    .addBooleanOption((option) => option.setName('zip').setDescription('Упаковать файл в ZIP'));
}

export function readExportFormat(interaction: ChatInputCommandInteraction) {
  const format = configFormats.find((value) => value === interaction.options.getString('format')) ?? 'yml';
  const compact = interaction.options.getBoolean('compact') ?? false;
  const zip = interaction.options.getBoolean('zip') ?? false;
  return { format, compact, zip, extension: zip ? 'zip' : format };
}
