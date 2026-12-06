import { DiscordAPIError, RESTJSONErrorCodes } from 'discord.js';

export async function withDiscordPermissions<T>(operation: string, hint: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!(error instanceof DiscordAPIError) || error.code !== RESTJSONErrorCodes.MissingPermissions) throw error;
    throw new Error(`Discord отклонил операцию «${operation}» (50013). ${hint}`, { cause: error });
  }
}
