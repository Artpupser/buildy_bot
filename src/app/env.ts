export interface BotEnvironment {
  readonly token: string;
  readonly guildId?: string;
  readonly dataDirectory: string;
}

export function readBotEnvironment(): BotEnvironment {
  const token = process.env.DISCORD_TOKEN?.trim();
  if (!token) throw new Error('Задайте DISCORD_TOKEN в .env.');
  const guildId = process.env.DISCORD_GUILD_ID?.trim();
  if (guildId && !/^\d{17,20}$/.test(guildId)) throw new Error('DISCORD_GUILD_ID должен быть ID сервера.');
  return { token, guildId: guildId || undefined, dataDirectory: process.env.BUILDER_DATA_DIR ?? './data' };
}

export function readEditorEnvironment() {
  const host = process.env.BUILDER_EDITOR_HOST || '127.0.0.1';
  const port = Number(process.env.BUILDER_EDITOR_PORT || 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('BUILDER_EDITOR_PORT должен быть от 1 до 65535.');
  return { host, port };
}
