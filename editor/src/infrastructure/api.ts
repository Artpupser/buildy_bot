import type { ImageOutputFormat, MediaProfile } from '../../../src/shared/constants/media-profiles';
import type { Format, Models } from '../core/types';

export async function fetchSchema(signal: AbortSignal) {
  const response = await fetch('/openapi.json', { signal });
  if (!response.ok) throw new Error('Не удалось загрузить схему.');
  return await response.json() as { 'x-editor-formats': Format[]; 'x-editor-file-limit': number; components: { schemas: Models } };
}

export async function convertConfig(input: string, body: string | File, options: Record<string, string> = {}, signal?: AbortSignal) {
  const query = new URLSearchParams({ input, ...options });
  const response = await fetch(`/api/config/convert?${query}`, {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body, signal,
  });
  if (!response.ok) throw new Error((await response.json()).message ?? 'Не удалось обработать файл.');
  return response;
}

export async function validateSource(yaml: string, signal: AbortSignal) {
  const response = await fetch('/api/validate', {
    method: 'POST', headers: { 'Content-Type': 'application/yaml' }, body: yaml, signal,
  });
  const result = await response.json() as { valid: boolean; message?: string };
  if (!response.ok || !result.valid) throw new Error(result.message ?? 'Ошибка конфигурации.');
}

export async function optimizeMedia(body: Blob, profile: MediaProfile, format: ImageOutputFormat | undefined, signal: AbortSignal) {
  const params = new URLSearchParams({ profile });
  if (format) params.set('format', format);
  const response = await fetch(`/api/media/optimize?${params}`, {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body, signal,
  });
  const result = await response.json() as { data?: string; size?: number; originalSize?: number; message?: string };
  if (!response.ok || !result.data) throw new Error(result.message ?? 'Не удалось обработать файл.');
  return { data: result.data, size: result.size ?? 0, originalSize: result.originalSize ?? 0 };
}
