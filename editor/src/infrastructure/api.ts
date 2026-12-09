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
