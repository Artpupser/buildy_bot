import { Events } from 'discord.js';
import type { Client } from 'discord.js';
import type { Builder } from '../builder.js';
import { commands } from '../commands/index.js';
import { reportError } from './report-error.js';

export function routeInteractions(client: Client, builder: Builder) {
  client.on(Events.InteractionCreate, (interaction) => {
    if (!interaction.isChatInputCommand()) return;
    const command = commands.get(interaction.commandName);
    if (command) void command.execute(interaction, builder).catch((error: unknown) => console.error(reportError(error)));
  });
}
