import { Client, Events, GatewayIntentBits } from 'discord.js';

export function createBotClient() {
  const client = new Client({ intents: [GatewayIntentBits.Guilds] });
  client.on(Events.Error, (error) => console.error(error.name, error.message));
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => void client.destroy());
  }
  return client;
}
