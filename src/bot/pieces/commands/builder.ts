import { Command } from '@sapphire/framework';
import { Builder } from '../../../builder.js';
import { builderCommand, configureBuilderDefinition } from '../../../commands/builder/index.js';
import { botDependencies, commandGuild } from '../../dependencies.js';

export class BuilderCommand extends Command {
  constructor(context: Command.LoaderContext, options: Command.Options) {
    super(context, { ...options, name: 'builder', description: builderCommand.definition.description });
  }

  override registerApplicationCommands(registry: Command.Registry) {
    const { guildId } = botDependencies.resolve<{ guildId?: string }>(commandGuild);
    registry.registerChatInputCommand((definition) => configureBuilderDefinition(definition, Boolean(guildId)),
      guildId ? { guildIds: [guildId] } : undefined);
  }

  override chatInputRun(interaction: Command.ChatInputCommandInteraction) {
    return builderCommand.execute(interaction, botDependencies.resolve(Builder));
  }
}
