import type { ChatInputCommandInteraction, SlashCommandBuilder, SlashCommandSubcommandBuilder } from 'discord.js';
import type { Builder } from '../../modules/builder/builder.service.js';

export interface CommandContext {
  readonly interaction: ChatInputCommandInteraction<'cached'>;
  readonly builder: Builder;
}

export interface Subcommand {
  readonly name: string;
  readonly mutating?: boolean;
  build(command: SlashCommandSubcommandBuilder): SlashCommandSubcommandBuilder;
  execute(context: CommandContext): Promise<void>;
}

export interface CommandGroup {
  readonly definition: SlashCommandBuilder;
  execute(interaction: ChatInputCommandInteraction, builder: Builder): Promise<void>;
}
