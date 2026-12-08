import type { ChatInputCommandInteraction } from 'discord.js';
import { markdownOptions } from './options.js';

export function readFiles(interaction: ChatInputCommandInteraction) {
  const config = interaction.options.getAttachment('yaml', true);
  const markdown = markdownOptions.map((option) => interaction.options.getAttachment(option))
    .filter((file) => file !== null);
  return { config, markdown };
}
