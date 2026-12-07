import { DiscordAPIError } from 'discord.js';

export const allowedMentions = { parse: [] as never[] };

export function reportError(error: unknown): string {
  if (error instanceof DiscordAPIError) return `Discord отклонил запрос (${error.code}): ${error.message}`;
  if (error instanceof Error) return error.message;
  return 'Неизвестная ошибка.';
}
