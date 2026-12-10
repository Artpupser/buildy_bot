import { adaptDiscordImage } from '../../../infrastructure/filesystem/media-optimize.js';
import { Routes } from 'discord.js';
import type { APISoundboardSound, APISticker, Guild } from 'discord.js';
import type { Config } from '../../configuration/schemas/config.schema.js';
import { tryDiscordFeature } from '../../../infrastructure/discord/adapters/discord-permissions.js';
import { decodeDataUri } from '../../../shared/utils/data-uri.js';
import type { Ledger } from '../../state/state.service.js';
import { auditReason } from '../../../shared/constants/audit.js';
import { emojiFields } from '../emojis/emoji.resource.js';
import { assetRequired, expressionPermissionHint } from './expression-support.js';

export function fetchStickers(guild: Guild) {
  return guild.client.rest.get(Routes.guildStickers(guild.id)) as Promise<APISticker[]>;
}
export async function fetchSounds(guild: Guild) {
  const result = await guild.client.rest.get(Routes.guildSoundboardSounds(guild.id)) as { items: APISoundboardSound[] };
  return result.items;
}

export async function applyStickers(guild: Guild, stickers: NonNullable<Config['stickers']>, ledger: Ledger) {
  const attempt = await tryDiscordFeature('настройка стикеров', expressionPermissionHint, async () => {
    const rest = guild.client.rest;
    const current = await fetchStickers(guild);
    for (const [key, spec] of Object.entries(stickers)) {
      const existing = ledger.find('stickers', key, current, (entry) => entry.id, (entry) => entry.name === spec.name);
      const body = { name: spec.name, description: spec.description, tags: spec.tags };
      if (existing) {
        if (existing.name !== spec.name || existing.tags !== spec.tags || (spec.description !== undefined && existing.description !== spec.description)) {
          await rest.patch(Routes.guildSticker(guild.id, existing.id), { body, reason: auditReason });
        }
        await ledger.bind('stickers', key, existing.id);
      } else {
        const { mime, bytes } = decodeDataUri(await adaptDiscordImage(spec.file ?? assetRequired(spec.name, 'file'), 'sticker'));
        const ext = mime === 'application/json' ? 'json' : mime.slice(6);
        const result = await guild.stickers.create({
          name: spec.name, tags: spec.tags, description: spec.description ?? undefined,
          file: { attachment: bytes, name: `sticker.${ext}` }, reason: auditReason,
        });
        current.push({ id: result.id, name: result.name } as APISticker);
        await ledger.bind('stickers', key, result.id);
      }
    }
  });
  return attempt.skipped;
}

export async function applySoundboard(guild: Guild, soundboard: NonNullable<Config['soundboard']>, ledger: Ledger) {
  const attempt = await tryDiscordFeature('настройка звуковой панели', expressionPermissionHint, async () => {
    const rest = guild.client.rest;
    const current = await fetchSounds(guild);
    for (const [key, spec] of Object.entries(soundboard)) {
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
  });
  return attempt.skipped;
}
