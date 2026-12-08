import { SapphireClient } from '@sapphire/framework';
import { GatewayIntentBits } from 'discord.js';
import { observeRateLimits } from './rate-limiter.js';

export function createBotClient() {
  const client = new SapphireClient({
    intents: [GatewayIntentBits.Guilds],
    baseUserDirectory: new URL('../../interfaces/bot/pieces/', import.meta.url),
    loadMessageCommandListeners: false,
  });
  observeRateLimits(client.rest);
  return client;
}
