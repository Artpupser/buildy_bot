import type { Config } from '../configuration/schemas/config.schema.js';

export type BindingKind = 'roles' | 'channels' | 'webhooks' | 'automod' | 'emojis' | 'stickers' | 'soundboard';
export interface PostState {
  webhook: string;
  messages: string[];
}

export interface GuildState {
  version: 1;
  desired?: Config;
  bindings: Partial<Record<BindingKind, Record<string, string>>>;
  posts: Record<string, PostState>;
  media?: Record<string, string>;
  mediaIndex?: Record<string, string[]>;
  webhookAvatars?: Record<string, { source: string; discord: string | null }>;
  replacements: Record<string, string>;
  channelAliases?: Record<string, string>;
}
