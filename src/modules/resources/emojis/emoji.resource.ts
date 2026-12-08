import { Routes } from 'discord.js';
import type { APIEmoji, Guild } from 'discord.js';
import type { Config } from '../../configuration/schemas/config.schema.js';
import { withDiscordPermissions } from '../../../infrastructure/discord/adapters/discord-permissions.js';
import { inlineEmojiRenderer } from './inline-emoji.js';
import type { Ledger } from '../../state/state.service.js';
import { auditReason } from '../../../shared/constants/audit.js';
import { lookupId } from '../../state/resource-bindings.js';
import { assetRequired, expressionPermissionHint } from '../stickers/expression-support.js';

export function fetchEmojis(guild: Guild) {
  return guild.client.rest.get(Routes.guildEmojis(guild.id)) as Promise<(APIEmoji & { id: string; name: string })[]>;
}

export function emojiFields(ref: string | null | undefined, ledger: Ledger) {
  if (ref === undefined) return {};
  return ref?.startsWith('@emoji:')
    ? { emoji_id: lookupId(ledger, 'emojis', ref.slice(7)), emoji_name: null }
    : { emoji_id: null, emoji_name: ref };
}

export function applyGuildEmojis(guild: Guild, config: Config, ledger: Ledger) {
  return withDiscordPermissions('настройка эмодзи', expressionPermissionHint,
    () => reconcileEmojis(guild, config, ledger));
}

async function reconcileEmojis(guild: Guild, config: Config, ledger: Ledger) {
  const rest = guild.client.rest;
  const entries = Object.entries(config.emojis ?? {});
  const current = entries.length ? await fetchEmojis(guild) : [];
  const resolved = new Map<string, typeof current[number]>();
  for (const [key, spec] of entries) {
    const existing = ledger.find('emojis', key, current.filter((entry) => !entry.managed), (entry) => entry.id, (entry) => entry.name === spec.name);
    const roles = spec.roles?.map((ref) => lookupId(ledger, 'roles', ref));
    const body = { name: spec.name, roles };
    let emoji: typeof current[number];
    if (!existing) {
      const image = spec.image ?? assetRequired(spec.name, 'image');
      emoji = await rest.post(Routes.guildEmojis(guild.id), { body: { ...body, image }, reason: auditReason }) as typeof current[number];
      current.push(emoji);
    } else {
      emoji = existing;
      if (existing.name !== spec.name || (roles && [...(existing.roles ?? [])].sort().join() !== [...roles].sort().join())) {
        emoji = await rest.patch(Routes.guildEmoji(guild.id, existing.id), { body, reason: auditReason }) as typeof current[number];
        current[current.indexOf(existing)] = emoji;
      }
    }
    resolved.set(key, emoji);
    await ledger.bind('emojis', key, emoji.id);
  }
  return inlineEmojiRenderer((key) => resolved.get(key));
}
