import { DiscordAPIError, RESTJSONErrorCodes } from 'discord.js';

export function hasDiscordErrorCode(error: unknown, code: RESTJSONErrorCodes): boolean {
  return error instanceof DiscordAPIError && error.code === code;
}

export async function withDiscordPermissions<T>(operation: string, hint: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof DiscordAPIError && error.status === 404 && error.code === 0) {
      throw new Error(`Discord не нашёл ресурс для операции «${operation}» (HTTP 404).`, { cause: error });
    }
    if (hasDiscordErrorCode(error, RESTJSONErrorCodes.FeatureTemporarilyDisabledServerSide)) {
      throw new Error(`Discord отклонил операцию «${operation}» (40006). Настройка недоступна на этом сервере или не выполнены её требования.`, { cause: error });
    }
    if (!hasDiscordErrorCode(error, RESTJSONErrorCodes.MissingPermissions)) throw error;
    throw new Error(`Discord отклонил операцию «${operation}» (50013). ${hint}`, { cause: error });
  }
}

export function tryDiscordFeature<T>(operation: string, hint: string, run: () => Promise<T>) {
  return withDiscordPermissions(operation, hint, async (): Promise<{ result: T; skipped?: never } | { result?: never; skipped: string }> => {
    try {
      return { result: await run() };
    } catch (error) {
      if (!hasDiscordErrorCode(error, RESTJSONErrorCodes.FeatureTemporarilyDisabledServerSide)) throw error;
      return { skipped: 'Discord временно отключил возможность или её требования не выполнены (40006).' };
    }
  });
}
