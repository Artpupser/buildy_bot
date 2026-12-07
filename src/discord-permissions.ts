import { DiscordAPIError, RESTJSONErrorCodes } from 'discord.js';

export function hasDiscordErrorCode(error: unknown, code: RESTJSONErrorCodes): boolean {
  return error instanceof DiscordAPIError && error.code === code;
}

export async function withDiscordPermissions<T>(operation: string, hint: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!hasDiscordErrorCode(error, RESTJSONErrorCodes.MissingPermissions)) throw error;
    throw new Error(`Discord отклонил операцию «${operation}» (50013). ${hint}`, { cause: error });
  }
}
