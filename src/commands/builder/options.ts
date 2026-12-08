import type { SlashCommandSubcommandBuilder } from 'discord.js';

export const markdownOptions = ['md1', 'md2', 'md3', 'md4', 'md5'] as const;

export function withFiles(command: SlashCommandSubcommandBuilder) {
  command.addAttachmentOption((option) => option.setName('yaml').setDescription('Конфигурация YAML, JSON, TOML или ZIP до 8 МБ').setRequired(true));
  for (const name of markdownOptions) {
    command.addAttachmentOption((option) => option.setName(name).setDescription('Файл .md, указанный в конфигурации по имени'));
  }
  return command;
}

export function withRecreate(command: SlashCommandSubcommandBuilder) {
  return command.addBooleanOption((option) => option.setName('recreate').setDescription('Разрешить удалить старые каналы с сообщениями при пересоздании'));
}
