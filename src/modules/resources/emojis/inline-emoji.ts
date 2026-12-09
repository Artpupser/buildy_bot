import { rewriteOutsideCode } from '../../../shared/utils/markdown-inline.js';

export const serverEmojiPattern = /^\{\{emoji:([a-zA-Z0-9][a-zA-Z0-9_-]{0,63})\}\}/;
export const discordEmojiPattern = /^<(a?):([a-zA-Z0-9_]{2,32}):(\d{17,20})>/;

export type GuildEmoji = { id: string; name: string; animated?: boolean; available?: boolean };
export type RenderInlineEmoji = (text: string) => string;

export function discordEmojiCode(emoji: GuildEmoji) {
  return `<${emoji.animated ? 'a' : ''}:${emoji.name}:${emoji.id}>`;
}

export function inlineEmojiRenderer(find: (key: string) => GuildEmoji | undefined): RenderInlineEmoji {
  return (text) => rewriteServerEmoji(text, (key) => {
    const emoji = find(key);
    if (!emoji || emoji.available === false) throw new Error(`Эмодзи «${key}» недоступен на сервере.`);
    return discordEmojiCode(emoji);
  });
}

export function rewriteServerEmoji(text: string, resolve: (key: string) => string) {
  return rewriteOutsideCode(text, /\{\{emoji:[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}\}\}/,
    (token) => resolve(token.slice(8, -2)));
}
