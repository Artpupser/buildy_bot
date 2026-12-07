import { Events } from 'discord.js';
import type { Client } from 'discord.js';
import { commands } from '../commands/index.js';
import { reportError } from './report-error.js';

export function registerCommands(client: Client, guildId?: string) {
  client.once(Events.ClientReady, async (ready) => {
    try {
      const guild = guildId ? await ready.guilds.fetch(guildId) : undefined;
      for (const command of commands.values()) {
        const definition = command.definition.toJSON();
        if (guild) {
          const { contexts: _contexts, integration_types: _types, ...guildDefinition } = definition;
          await guild.commands.create(guildDefinition);
        } else {
          await ready.application.commands.create(definition);
        }
      }
      console.info(`Builder подключён как ${ready.user.tag}.`);
    } catch (error) {
      console.error('Регистрация slash-команд завершилась ошибкой.', reportError(error));
      process.exitCode = 1;
      await client.destroy();
    }
  });
}
