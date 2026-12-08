import { createBotClient } from '../infrastructure/discord/client.js';
import { configureBot } from './container.js';
import { bindClientEvents } from '../interfaces/bot/listeners/client-events.js';
import { readBotEnvironment } from './env.js';

export async function bootstrap() {
  const environment = readBotEnvironment();
  configureBot(environment);
  const client = createBotClient();
  bindClientEvents(client);
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => void client.destroy());
  }
  await client.login(environment.token);
}
