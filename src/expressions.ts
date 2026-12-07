import { Routes } from 'discord.js';
import type { APIEmoji, APISoundboardSound, APISticker, Guild } from 'discord.js';
import type { Config } from './config.js';
import { withDiscordPermissions } from './discord-permissions.js';
import { decodeDataUri } from './files.js';
import { inlineEmojiRenderer } from './inline-emoji.js';
import type { Ledger } from './state.js';
import { auditReason, lookupId } from './structure.js';

const expressionPermissionHint = 'Проверьте права «Создавать выражения сервера» и «Управлять выражениями сервера».';

export function fetchEmojis(guild: Guild) {
  return guild.client.rest.get(Routes.guildEmojis(guild.id)) as Promise<(APIEmoji & { id: string; name: string })[]>;
}
export function fetchStickers(guild: Guild) {
  return guild.client.rest.get(Routes.guildStickers(guild.id)) as Promise<APISticker[]>;
}
export async function fetchSounds(guild: Guild) {
  const result = await guild.client.rest.get(Routes.guildSoundboardSounds(guild.id)) as { items: APISoundboardSound[] };
  return result.items;
}

export function emojiFields(ref: string | null | undefined, ledger: Ledger) {
  if (ref === undefined) return {};
  return ref?.startsWith('@emoji:')
    ? { emoji_id: lookupId(ledger, 'emojis', ref.slice(7)), emoji_name: null }
    : { emoji_id: null, emoji_name: ref };
}

function assetRequired(name: string, field: string): never {
  throw new Error(`Объект «${name}» отсутствует. Для создания требуется поле ${field} с файлом в формате data URI.`);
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

export function applyExpressions(guild: Guild, config: Config, ledger: Ledger) {
  return withDiscordPermissions('настройка стикеров и звуковой панели', expressionPermissionHint,
    () => reconcileStickersAndSounds(guild, config, ledger));
}

async function reconcileStickersAndSounds(guild: Guild, config: Config, ledger: Ledger) {
  const rest = guild.client.rest;

  if (config.stickers) {
    const current = await fetchStickers(guild);
    for (const [key, spec] of Object.entries(config.stickers)) {
      const existing = ledger.find('stickers', key, current, (entry) => entry.id, (entry) => entry.name === spec.name);
      const body = { name: spec.name, description: spec.description, tags: spec.tags };
      if (existing) {
        if (existing.name !== spec.name || existing.tags !== spec.tags || (spec.description !== undefined && existing.description !== spec.description)) {
          await rest.patch(Routes.guildSticker(guild.id, existing.id), { body, reason: auditReason });
        }
        await ledger.bind('stickers', key, existing.id);
      } else {
        const { mime, bytes } = decodeDataUri(spec.file ?? assetRequired(spec.name, 'file'));
        const ext = mime === 'application/json' ? 'json' : mime.slice(6);
        const result = await guild.stickers.create({
          name: spec.name, tags: spec.tags, description: spec.description ?? undefined,
          file: { attachment: bytes, name: `sticker.${ext}` }, reason: auditReason,
        });
        current.push({ id: result.id, name: result.name } as APISticker);
        await ledger.bind('stickers', key, result.id);
      }
    }
  }

  if (config.soundboard) {
    const current = await fetchSounds(guild);
    for (const [key, spec] of Object.entries(config.soundboard)) {
      const existing = ledger.find('soundboard', key, current, (entry) => entry.sound_id, (entry) => entry.name === spec.name);
      const emoji = emojiFields(spec.emoji, ledger);
      const body = { name: spec.name, volume: spec.volume, ...emoji };
      if (existing) {
        if (existing.name !== spec.name || (spec.volume !== undefined && existing.volume !== spec.volume)
          || (spec.emoji !== undefined && (existing.emoji_name !== emoji.emoji_name || existing.emoji_id !== emoji.emoji_id))) {
          await rest.patch(Routes.guildSoundboardSound(guild.id, existing.sound_id), { body, reason: auditReason });
        }
        await ledger.bind('soundboard', key, existing.sound_id);
      } else {
        const sound = spec.file ?? assetRequired(spec.name, 'file');
        const result = await rest.post(Routes.guildSoundboardSounds(guild.id), { body: { ...body, sound }, reason: auditReason }) as APISoundboardSound;
        current.push(result);
        await ledger.bind('soundboard', key, result.sound_id);
      }
    }
  }
}
