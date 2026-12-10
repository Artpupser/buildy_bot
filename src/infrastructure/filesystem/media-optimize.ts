import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { supportsWebp } from '../../shared/constants/media-profiles.js';
import type { ImageOutputFormat, MediaProfile } from '../../shared/constants/media-profiles.js';
import { asDataUri, decodeDataUri } from '../../shared/utils/data-uri.js';

const run = promisify(execFile);
const KiB = 1024;
export const mediaInputLimit = 16 * 1024 * KiB;
type Format = { demuxer: string; mime: string; animated?: boolean; duration?: number; width?: number; height?: number };

function animationDuration(bytes: Buffer, png: boolean) {
  let duration = 0;
  for (let offset = png ? 8 : 12; offset + (png ? 12 : 8) <= bytes.length;) {
    const type = bytes.toString('ascii', offset + (png ? 4 : 0), offset + (png ? 8 : 4));
    const length = png ? bytes.readUInt32BE(offset) : bytes.readUInt32LE(offset + 4);
    const next = offset + length + (png ? 12 : 8 + (length % 2));
    if (next > bytes.length) break;
    if (png && type === 'fcTL' && length === 26) {
      duration += bytes.readUInt16BE(offset + 28) / (bytes.readUInt16BE(offset + 30) || 100);
    }
    if (!png && type === 'ANMF' && length >= 16) duration += bytes.readUIntLE(offset + 20, 3) / 1000;
    offset = next;
  }
  return duration || undefined;
}

function inspect(bytes: Buffer): Format | undefined {
  const has = (value: string, offset = 0) => bytes.subarray(offset, offset + value.length).toString('latin1') === value;
  if (has('\x89PNG\r\n\x1a\n')) {
    const duration = animationDuration(bytes, true);
    return { demuxer: duration ? 'apng' : 'png_pipe', mime: 'image/png', animated: Boolean(duration), duration };
  }
  if (has('\xff\xd8\xff')) return { demuxer: 'jpeg_pipe', mime: 'image/jpeg' };
  if (has('GIF87a') || has('GIF89a')) return { demuxer: 'gif', mime: 'image/gif', animated: true };
  if (has('RIFF') && has('WEBP', 8)) {
    if (bytes.length >= 30 && has('VP8X', 12) && ((bytes[20] ?? 0) & 2)) {
      return { demuxer: 'webp_pipe', mime: 'image/webp', animated: true, duration: animationDuration(bytes, false),
        width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 };
    }
    return { demuxer: 'webp_pipe', mime: 'image/webp' };
  }
  if (has('RIFF') && has('WAVE', 8)) return { demuxer: 'wav', mime: 'audio/wav' };
  if (has('OggS')) return { demuxer: 'ogg', mime: 'audio/ogg' };
  if (has('fLaC')) return { demuxer: 'flac', mime: 'audio/flac' };
  if (has('ID3') || (bytes[0] === 255 && ((bytes[1] ?? 0) & 224) === 224)) return { demuxer: 'mp3', mime: 'audio/mpeg' };
  if (has('ftyp', 4)) return { demuxer: 'mov', mime: 'audio/mp4' };
}

export async function optimizeMedia(bytes: Buffer, profile: MediaProfile, outputFormat?: ImageOutputFormat) {
  if (outputFormat === 'webp' && !supportsWebp(profile)) throw new Error('В этом поле Discord не принимает WebP.');
  if (outputFormat && outputFormat !== 'webp' && profile !== 'guild') throw new Error('Формат баннера доступен только для изображений сервера.');
  const format = inspect(bytes);
  if (!outputFormat && !format && profile === 'sticker' && bytes.length <= 512 * KiB) {
    try {
      const lottie = JSON.parse(bytes.toString('utf8'));
      if (Array.isArray(lottie?.layers) && typeof lottie.fr === 'number') return result('application/json', bytes, bytes.length);
    } catch {}
  }
  if (!format) throw new Error('Формат файла не поддерживается.');
  const audio = format.mime.startsWith('audio/');
  if (outputFormat && audio) throw new Error('Выберите изображение.');
  if (outputFormat === 'png' && format.animated) throw new Error('Для статического баннера выберите PNG, JPEG или статический WebP.');
  if (outputFormat === 'gif' && !format.animated) throw new Error('Для анимированного баннера выберите GIF с анимацией.');
  if ((profile === 'soundboard' && !audio) || (audio && profile !== 'soundboard' && profile !== 'library')) {
    throw new Error('Тип файла не подходит для выбранного поля.');
  }
  if ((profile === 'role-icon' || profile === 'server-hub') && format.animated) {
    throw new Error('Для этого поля выберите статическое изображение.');
  }
  const limit = ['emoji', 'role-icon'].includes(profile) ? 256 * KiB : ['sticker', 'soundboard'].includes(profile) ? 512 * KiB : 6 * 1024 * KiB - KiB;
  const dir = await mkdtemp(join(tmpdir(), 'builder-media-'));
  try {
    const input = join(dir, 'input');
    const output = join(dir, 'output');
    await writeFile(input, bytes);
    const inputArgs = (demuxer: string, file: string) => ['-max_alloc', '67108864', '-protocol_whitelist', 'file', '-f', demuxer, '-i', file];
    const options = { timeout: 20_000, killSignal: 'SIGKILL' as const, maxBuffer: 128 * KiB };
    let width = format.width ?? 0;
    let height = format.height ?? 0;
    let duration = format.duration;
    if (!width || !height) {
      const probe = await run('ffprobe', ['-v', 'error', ...inputArgs(format.demuxer, input), '-show_entries',
        'stream=codec_type,width,height,duration:format=duration', '-of', 'json'], options);
      const metadata = JSON.parse(probe.stdout);
      const stream = metadata.streams?.find((item: { codec_type: string }) => item.codec_type === (audio ? 'audio' : 'video'));
      if (!stream) throw new Error('В файле отсутствует нужная дорожка.');
      width = Number(stream.width);
      height = Number(stream.height);
      duration ??= Number(metadata.format?.duration ?? stream.duration);
    }
    if (profile === 'soundboard' || (profile === 'sticker' && format.animated)) {
      const maximum = profile === 'soundboard' ? 5.2 : 5;
      if (!duration || duration > maximum) throw new Error(`Анимация или звук должны длиться не более ${maximum} с.`);
    }
    const size = { 'role-icon': 64, emoji: 128, sticker: 320, guild: 1024, 'server-hub': 1920, library: 1920, soundboard: 1920 }[profile];
    const square = ['role-icon', 'emoji', 'sticker'].includes(profile);
    if (!audio && (!width || !height || width * height > 40_000_000)) throw new Error('Размер изображения слишком велик или неизвестен.');
    const withinDimensions = square ? width === size && height === size : Math.max(width, height) <= size;
    const matchesOutput = outputFormat !== undefined && format.mime === `image/${outputFormat}`;
    const compatibleAnimation = outputFormat ? matchesOutput : format.mime === 'image/gif'
      || (['sticker', 'library'].includes(profile) && format.demuxer === 'apng')
      || (['library', 'emoji'].includes(profile) && format.mime === 'image/webp');
    if (format.animated && bytes.length <= limit && withinDimensions && compatibleAnimation) {
      return result(format.mime, bytes, bytes.length);
    }
    let source = inputArgs(format.demuxer, input);
    if (format.animated && format.mime === 'image/webp') {
      const intermediate = join(dir, 'animation.gif');
      await run('convert', ['-limit', 'memory', '64MiB', '-limit', 'map', '128MiB', '-limit', 'disk', '128MiB',
        '-limit', 'thread', '1', '-limit', 'list-length', '600', `webp:${input}`, '-coalesce',
        '-resize', `${size}x${size}>`, `gif:${intermediate}`], options);
      source = inputArgs('gif', intermediate);
    }
    const filter = `scale=w='min(iw,${size})':h='min(ih,${size})':force_original_aspect_ratio=decrease`
      + (square ? `,format=rgba,pad=${size}:${size}:(ow-iw)/2:(oh-ih)/2:color=0x00000000` : '');
    let mime: string;
    let args: string[];
    if (audio) {
      mime = 'audio/ogg';
      args = ['-map', '0:a:0', '-vn', '-ac', profile === 'soundboard' ? '1' : '2', '-c:a', 'libopus',
        '-b:a', profile === 'soundboard' ? '48k' : '80k', '-f', 'ogg'];
    } else if ((profile === 'emoji' || outputFormat === 'webp') && format.animated) {
      mime = 'image/webp';
      args = ['-an', '-vf', `${filter},fps=15`, '-c:v', 'libwebp_anim', '-quality', '75', '-compression_level', '4',
        '-loop', '0', '-f', 'webp'];
    } else if (format.animated) {
      mime = 'image/gif';
      args = ['-an', '-filter_complex', `${filter},fps=15,split[a][b];[a]palettegen=reserve_transparent=1[p];[b][p]paletteuse`,
        '-loop', '0', '-f', 'gif'];
    } else if (outputFormat !== 'webp' && ['sticker', 'guild', 'role-icon'].includes(profile)) {
      mime = 'image/png';
      args = ['-vf', filter, '-frames:v', '1', '-c:v', 'png', '-f', 'image2', '-update', '1'];
    } else {
      mime = 'image/webp';
      args = ['-vf', filter, '-frames:v', '1', '-c:v', 'libwebp', '-quality', '82', '-f', 'webp'];
    }
    await run('ffmpeg', ['-v', 'error', '-nostdin', '-threads', '1', '-filter_threads', '1', '-filter_complex_threads', '1',
      ...source, ...args, '-fs', String(limit + 1), output], options);
    const length = (await stat(output)).size;
    const keepSupportedOriginal = (profile === 'library' && ['image/jpeg', 'image/png', 'image/webp', 'audio/ogg', 'audio/mpeg'].includes(format.mime))
      || (profile === 'guild' && ['image/jpeg', 'image/png'].includes(format.mime));
    const canKeep = (outputFormat ? matchesOutput && withinDimensions : keepSupportedOriginal && (audio || withinDimensions))
      && bytes.length <= limit;
    if (canKeep && length >= bytes.length) return result(format.mime, bytes, bytes.length);
    if (!length || length > limit) throw new Error('Файл после обработки превышает лимит Discord или YAML.');
    return result(mime, await readFile(output), bytes.length);
  } catch (issue) {
    if (issue instanceof Error && 'code' in issue) throw new Error('Не удалось обработать медиа. Проверьте формат и размер файла.');
    throw issue;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function result(mime: string, bytes: Buffer, originalSize: number) {
  return { data: asDataUri(mime, bytes), mime, size: bytes.length, originalSize };
}

export async function adaptDiscordImage<T extends string | null | undefined>(value: T, profile: 'guild' | 'sticker' | 'role-icon'): Promise<T | string> {
  if (!value?.startsWith('data:image/webp;')) return value;
  return (await optimizeMedia(decodeDataUri(value).bytes, profile)).data;
}
