import { RESTEvents } from 'discord.js';
import type { REST } from 'discord.js';
import { logGlobalDiscordLimit } from '../logging/bot-logger.js';

export function observeRateLimits(rest: REST) {
  rest.on(RESTEvents.RateLimited, (limit) => {
    if (limit.global) logGlobalDiscordLimit(limit.retryAfter);
  });
}
