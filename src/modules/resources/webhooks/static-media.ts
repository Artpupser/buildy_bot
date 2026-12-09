import { createHash } from 'node:crypto';
import { RESTJSONErrorCodes, Routes } from 'discord.js';
import type { APIMessage, Guild } from 'discord.js';
import { fileLimit } from '../../../shared/constants/limits.js';
import type { Config } from '../../configuration/schemas/config.schema.js';
import { hasDiscordErrorCode } from '../../../infrastructure/discord/adapters/discord-permissions.js';
import { decodeDataUri } from '../../../shared/utils/data-uri.js';
import { readBounded } from '../../../infrastructure/discord/adapters/cdn.js';
import { splitMessage } from '../../../shared/utils/message-chunks.js';
import { tenorGifUrl } from '../../../shared/utils/media-sources.js';
import type { Ledger } from '../../state/state.service.js';
import { channelId } from '../channels/channel.resource.js';

const extensions: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp',
  'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-wav': 'wav',
};

async function loadAsset(source: NonNullable<Config['static-media']>[string]['source']) {
  if ('data' in source) return decodeDataUri(source.data);
  const url = tenorGifUrl(source.tenor);
  if (!url) throw new Error('Некорректная ссылка на Tenor GIF.');
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(25_000) });
  if (!response.ok) throw new Error(`Tenor CDN вернул HTTP ${response.status}.`);
  const bytes = await readBounded(response, fileLimit);
  if (!/^GIF8[79]a$/.test(bytes.subarray(0, 6).toString('ascii'))) throw new Error('Tenor вернул данные другого формата вместо GIF.');
  return { bytes, mime: 'image/gif' };
}

export type PostMedia = { kind: 'image' | 'audio'; name: string; url: string };

export async function uploadStaticMedia(guild: Guild, config: Config, ledger: Ledger): Promise<Map<string, PostMedia>> {
  const assets = new Map<string, PostMedia>();
  if (!config['static-media'] || !Object.keys(config['static-media']).length) return assets;
  const ref = config['system-channels']?.['static-media'];
  if (!ref) throw new Error('Для медиатеки нужен системный канал.');
  const channel = channelId(config, ledger, ref);
  ledger.data.media ??= {};
  const saved = ledger.data.media;
  const resolved = new Map<string, APIMessage>();
  const rest = guild.client.rest;
  for (const [key, spec] of Object.entries(config['static-media'])) {
    const source = spec.source;
    const hash = createHash('sha256').update('data' in source ? source.data : tenorGifUrl(source.tenor)?.href ?? source.tenor).digest('hex');
    const storageKey = `${channel}/${hash}`;
    let message = resolved.get(hash);
    if (!message && saved[storageKey]) {
      try {
        message = await rest.get(Routes.channelMessage(channel, saved[storageKey])) as APIMessage;
      } catch (error) {
        if (!hasDiscordErrorCode(error, RESTJSONErrorCodes.UnknownMessage)) throw error;
      }
    }
    if (!message?.attachments[0]) {
      const { mime, bytes } = await loadAsset(source);
      if (!bytes.length || !extensions[mime]) throw new Error(`Файл «${key}» пуст или использует неподдерживаемый тип.`);
      message = await rest.post(Routes.channelMessages(channel), {
        body: { content: spec.name, allowed_mentions: { parse: [] }, nonce: createHash('sha256').update(storageKey).digest('hex').slice(0, 24), enforce_nonce: true },
        files: [{ name: `${key}.${extensions[mime]}`, data: bytes, contentType: mime }],
      }) as APIMessage;
      if (!message.attachments[0]) throw new Error(`Discord не вернул вложение «${key}».`);
      saved[storageKey] = message.id;
      await ledger.save();
    }
    resolved.set(hash, message);
    const attachment = message.attachments[0];
    const isImage = ('tenor' in source || source.data.startsWith('data:image/'));
    if (!attachment) throw new Error(`Вложение «${key}» недоступно.`);
    const url = new URL(attachment.url);
    url.search = '';
    assets.set(key, isImage
      ? { kind: 'image', name: spec.name, url: url.href }
      : { kind: 'audio', name: spec.name, url: `https://discord.com/channels/${guild.id}/${channel}/${message.id}` });
  }
  return assets;
}

export async function publishMediaIndex(guild: Guild, config: Config, ledger: Ledger) {
  const ref = config['system-channels']?.['static-media'];
  if (!ref) return;
  const channel = channelId(config, ledger, ref);
  const links: string[] = [];
  for (const [channelKey, spec] of Object.entries(config.channels ?? {})) {
    const target = ledger.id('channels', channelKey);
    if (!target || target === channel) continue;
    for (const key of Object.keys(spec.static ?? {})) {
      const firstMessage = ledger.data.posts[`${channelKey}/${key}`]?.messages[0];
      if (firstMessage) links.push(`- [${channelKey} / ${key}](https://discord.com/channels/${guild.id}/${target}/${firstMessage})`);
    }
  }
  ledger.data.mediaIndex ??= {};
  ledger.data.mediaIndex[channel] ??= [];
  const slots = ledger.data.mediaIndex[channel];
  const messages = links.length ? splitMessage(`# Статические посты\n${links.join('\n')}`) : [];
  const rest = guild.client.rest;
  for (const [index, content] of messages.entries()) {
    const id = slots[index];
    const body = { content, allowed_mentions: { parse: [] } };
    if (id) {
      const route = Routes.channelMessage(channel, id);
      try {
        const current = await rest.get(route) as APIMessage;
        if (current.content !== content) await rest.patch(route, { body });
        continue;
      } catch (error) {
        if (!hasDiscordErrorCode(error, RESTJSONErrorCodes.UnknownMessage)) throw error;
      }
    }
    const message = await rest.post(Routes.channelMessages(channel), { body }) as APIMessage;
    slots[index] = message.id;
    await ledger.save();
  }
  while (slots.length > messages.length) {
    const id = slots.at(-1);
    if (!id) break;
    try {
      await rest.delete(Routes.channelMessage(channel, id));
    } catch (error) {
      if (!hasDiscordErrorCode(error, RESTJSONErrorCodes.UnknownMessage)) throw error;
    }
    slots.pop();
    await ledger.save();
  }
}
