import { SapphireClient } from '@sapphire/framework';
import { Events, GatewayIntentBits } from 'discord.js';

export function createBotClient() {
  const client = new SapphireClient({
    intents: [GatewayIntentBits.Guilds],
    baseUserDirectory: new URL('./pieces/', import.meta.url),
    loadMessageCommandListeners: false,
  });
  client.once(Events.ClientReady, (ready) => console.info(`Builder подключён как ${ready.user.tag}.`));
  client.on(Events.Error, (error) => console.error(error.name, error.message));
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => void client.destroy());
  }
  return client;
}
