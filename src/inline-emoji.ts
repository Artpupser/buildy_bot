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
  let code = 0;
  let fenced = false;
  return text.replace(/\\[^\n]|`+|\n|\{\{emoji:([a-zA-Z0-9][a-zA-Z0-9_-]{0,63})\}\}/g,
    (token: string, key: string | undefined, offset: number) => {
      if (token === '\n' && !fenced) code = 0;
      if (token.startsWith('`')) {
        const start = text.lastIndexOf('\n', offset - 1) + 1;
        const lineStart = /^ {0,3}$/.test(text.slice(start, offset));
        if (fenced && lineStart && token.length >= code) {
          code = 0;
          fenced = false;
        } else if (!fenced && token.length === code) code = 0;
        else if (!code) {
          code = token.length;
          fenced = lineStart && code >= 3;
        }
      }
      return !code && key ? resolve(key) : token;
    });
}
