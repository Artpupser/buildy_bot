import { Events } from 'discord.js';
import type { Client } from 'discord.js';
import { logBotError, logBotReady } from '../../../infrastructure/logging/bot-logger.js';

export function bindClientEvents(client: Client) {
  client.once(Events.ClientReady, (ready) => logBotReady(ready.user.tag));
  client.on(Events.Error, logBotError);
}
