export function logBotReady(tag: string) {
  console.info(`Builder подключён как ${tag}.`);
}

export function logBotError(error: Error) {
  console.error(error.name, error.message);
}

export function logGlobalDiscordLimit(retryAfter: number) {
  console.info(`Discord ограничил скорость запросов Builder на ${retryAfter} мс.`);
}
