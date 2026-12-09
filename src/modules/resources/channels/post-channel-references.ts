import { rewriteOutsideCode } from '../../../shared/utils/markdown-inline.js';

export const postChannelPattern = /^\{\{channel:([^{}\r\n]{1,100})\}\}/u;
export const channelMentionPattern = /^<#(\d{17,20})>/;
const channelUrl = /^https:\/\/(?:discord\.com|discordapp\.com)\/channels\/(\d{17,20})\/(\d{17,20})(?![\d/])/u;
const bareChannel = /^(?<!\S)#[\p{L}\p{M}\p{N}_-]{1,100}/u;
const tokens = new RegExp([postChannelPattern, channelMentionPattern, channelUrl, bareChannel]
  .map(({ source }) => source.slice(1)).join('|'), 'u');

type Channel = { key: string; name: string; id?: string; tag?: string };
type LiveChannel = { id: string; name: string };
const normalized = (name: string) => name.trim().normalize('NFC').toLowerCase();
const indexed = <T>(entries: readonly T[], key: (entry: T) => string) => {
  const result = new Map<string, T[]>();
  for (const entry of entries) {
    const name = key(entry);
    const group = result.get(name);
    if (group) group.push(entry);
    else result.set(name, [entry]);
  }
  return result;
};

export function createPostChannelLookup(channels: readonly Channel[], live: readonly LiveChannel[] = []) {
  const byKey = new Map(channels.map((channel) => [channel.key, channel]));
  const tags = indexed(channels.filter(({ tag }) => tag), ({ tag }) => `@${tag}`);
  const configNames = indexed(channels, ({ name }) => normalized(name));
  const liveNames = indexed(live, ({ name }) => normalized(name));
  const ids = new Map([...channels, ...live].flatMap((channel) => channel.id ? [[channel.id, channel] as const] : []));

  const named = (ref: string) => {
    const name = normalized(ref);
    return configNames.get(name) ?? liveNames.get(name) ?? [];
  };
  return {
    id: (id: string) => ids.get(id),
    named,
    matches(ref: string) {
      const key = byKey.get(ref);
      return key ? [key] : tags.get(normalized(ref)) ?? named(ref);
    },
  };
}

export function rewritePostChannels(text: string, lookup: ReturnType<typeof createPostChannelLookup>,
  aliases: ReadonlyMap<string, string>, guildId: string) {
  return rewriteOutsideCode(text, tokens, (token) => {
    const explicit = postChannelPattern.exec(token)?.[1];
    if (explicit !== undefined) {
      const matches = lookup.matches(explicit.trim());
      if (matches.length > 1) throw new Error(`У ссылки «${explicit}» несколько совпадений. Укажите ключ канала.`);
      const id = matches[0]?.id;
      if (!id) throw new Error(`Не найден канал для ссылки «${explicit}».`);
      return `<#${id}>`;
    }
    const mention = channelMentionPattern.exec(token)?.[1];
    if (mention) {
      const mapped = !lookup.id(mention) && aliases.get(mention);
      return mapped ? `<#${mapped}>` : token;
    }
    const old = channelUrl.exec(token)?.[2];
    if (old) {
      const mapped = !lookup.id(old) && aliases.get(old);
      return mapped ? `https://discord.com/channels/${guildId}/${mapped}` : token;
    }
    const matches = lookup.named(token.slice(1));
    return matches.length === 1 && matches[0]?.id ? `<#${matches[0].id}>` : token;
  });
}
