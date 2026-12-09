import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { imageOutputFormats, mediaProfiles } from '../../shared/constants/media-profiles.js';
import { z } from 'zod';
import { resolveTenor, searchTenor } from '../../infrastructure/http/tenor.js';
import { configSchema } from '../../modules/configuration/schemas/config.schema.js';
import { fileLimit } from '../../shared/constants/limits.js';
import { packConfig, unpackConfig } from '../../modules/configuration/config.archive.js';
import { configExtension, configFormats, configMime } from '../../modules/configuration/config.parser.js';
import { editorAssets, mime } from './assets.js';
import { readEditorEnvironment } from '../../app/env.js';
import { mediaInputLimit, optimizeMedia } from '../../infrastructure/filesystem/media-optimize.js';

type Schema = Record<string, unknown> & {
  properties?: Record<string, Schema>;
  additionalProperties?: Schema | boolean;
  items?: Schema;
  anyOf?: Schema[];
  oneOf?: Schema[];
};

function exposeMapEntries(schema: Schema, name: string, models: Record<string, Schema>) {
  for (const [field, child] of Object.entries(schema.properties ?? {})) {
    exposeMapEntries(child, `${name}.${field}`, models);
  }
  if (schema.items) exposeMapEntries(schema.items, `${name}.item`, models);
  for (const [index, item] of (schema.anyOf ?? schema.oneOf ?? []).entries()) {
    exposeMapEntries(item, `${name}.variant${index + 1}`, models);
  }
  const value = schema.additionalProperties;
  if (typeof value === 'object' && value.properties) {
    const model = `${name}.entry`;
    exposeMapEntries(value, model, models);
    models[model] = value;
    schema.additionalProperties = { $ref: `#/components/schemas/${model}` };
  }
}

function openApiDocument() {
  const { $schema: _dialect, ...schema } = z.toJSONSchema(configSchema, { io: 'input' }) as Schema;
  const models: Record<string, Schema> = { Config: schema };
  exposeMapEntries(schema, 'Config', models);
  const result = {
    type: 'object',
    required: ['valid'],
    properties: {
      valid: { type: 'boolean', description: 'Прошла ли конфигурация проверку.' },
      message: { type: 'string', description: 'Причина ошибки проверки.' },
    },
  };
  return {
    openapi: '3.1.0',
    'x-editor-file-limit': fileLimit,
    'x-editor-formats': configFormats,
    info: { title: 'Конфигурация Discord Builder', version: '1' },
    paths: {
      '/api/validate': {
        post: {
          operationId: 'validateConfig',
          summary: 'Проверить конфигурацию',
          description: 'Проверяет формат и ссылки между объектами конфигурации. Discord и содержимое Markdown-вложений проверяются при применении ботом.',
          requestBody: {
            required: true,
            content: Object.fromEntries([...configFormats, 'zip' as const].map((format) => [
              configMime[format], { schema: format === 'yml' || format === 'json' ? { $ref: '#/components/schemas/Config' }
                : format === 'zip' ? { type: 'string', format: 'binary' } : { type: 'string' } },
            ])),
          },
          responses: Object.fromEntries([
            ['200', 'Конфигурация корректна'],
            ['413', 'Файл превышает лимит'],
            ['415', 'Неподдерживаемый тип содержимого'],
            ['422', 'Ошибка в конфигурации'],
          ].map(([status, description]) => [status, { description, content: { 'application/json': { schema: result } } }])),
        },
      },
    },
    components: { schemas: models },
  };
}

editorAssets.set('/openapi.json', { type: mime.json, body: JSON.stringify(openApiDocument()) });

function json(response: ServerResponse, status: number, valid: boolean, message?: string) {
  response.writeHead(status, { 'Content-Type': mime.json, 'Cache-Control': 'no-store' });
  response.end(JSON.stringify({ valid, message }));
}

async function readBody(request: IncomingMessage, limit: number) {
  if (Number(request.headers['content-length']) > limit) return;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > limit) return;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

async function validate(request: IncomingMessage, response: ServerResponse) {
  const contentType = request.headers['content-type']?.split(';')[0]?.trim().toLowerCase();
  const format = contentType === 'text/yaml' ? 'yml'
    : ([...configFormats, 'zip'] as const).find((key) => configMime[key] === contentType);
  if (!format) {
    request.resume();
    json(response, 415, false, 'Передайте YAML, JSON, TOML, TOON, KDL или ZIP.');
    return;
  }
  const body = await readBody(request, fileLimit);
  if (!body) {
    request.resume();
    json(response, 413, false, 'Файл превышает 8 МиБ.');
    return;
  }
  try {
    await unpackConfig(body, format);
    json(response, 200, true);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Ошибка проверки конфигурации.';
    json(response, 422, false, message.slice(0, 3_000));
  }
}

async function convertConfig(request: IncomingMessage, response: ServerResponse) {
  const query = new URL(request.url ?? '/', 'http://editor.local').searchParams;
  const format = configFormats.find((value) => value === query.get('format')) ?? 'yml';
  const zip = query.get('zip') === 'true';
  try {
    const input = configExtension(query.get('input') ?? 'builder.yml');
    const body = await readBody(request, fileLimit);
    if (!body) {
      request.resume();
      json(response, 413, false, 'Файл превышает 8 МиБ.');
      return;
    }
    const config = await unpackConfig(body, input, zip ? new Map() : undefined);
    const bytes = packConfig(config, { format, zip, compact: query.get('compact') === 'true' });
    response.writeHead(200, { 'Content-Type': configMime[zip ? 'zip' : format], 'Cache-Control': 'no-store' });
    response.end(bytes);
  } catch (error) {
    request.resume();
    if (!request.aborted) json(response, 422, false, (error instanceof Error ? error.message : 'Не удалось обработать файл.').slice(0, 3_000));
  }
}

let activeMediaUploads = 0;

async function convertMedia(request: IncomingMessage, response: ServerResponse) {
  const query = new URL(request.url ?? '/', 'http://editor.local').searchParams;
  const profile = mediaProfiles.find((item) => item === query.get('profile'));
  const requestedFormat = query.get('format');
  const outputFormat = imageOutputFormats.find((item) => item === requestedFormat);
  if (!profile || (requestedFormat !== null && !outputFormat) || request.headers['content-type'] !== 'application/octet-stream') {
    request.resume();
    json(response, 415, false, 'Передайте файл и укажите назначение.');
    return;
  }
  if (activeMediaUploads >= 2) {
    request.resume();
    json(response, 429, false, 'Редактор уже обрабатывает два файла. Повторите попытку через несколько секунд.');
    return;
  }
  activeMediaUploads++;
  try {
    const bytes = await readBody(request, mediaInputLimit);
    if (!bytes) {
      request.resume();
      json(response, 413, false, 'Исходный файл превышает 16 МиБ.');
      return;
    }
    const result = await optimizeMedia(bytes, profile, outputFormat);
    response.writeHead(200, { 'Content-Type': mime.json, 'Cache-Control': 'no-store' });
    response.end(JSON.stringify(result));
  } catch (issue) {
    if (!request.aborted) json(response, 422, false, issue instanceof Error ? issue.message : 'Не удалось обработать медиа.');
  } finally {
    activeMediaUploads--;
  }
}

async function handle(request: IncomingMessage, response: ServerResponse) {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Content-Security-Policy', [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https://cdn.discordapp.com https://media.tenor.com https://media1.tenor.com", "media-src 'self' data:", "font-src 'self' data:", "object-src 'none'", "frame-ancestors 'self'", "base-uri 'none'",
  ].join('; '));
  const path = request.url?.split('?')[0] ?? '/';
  if (path === '/api/validate' && request.method === 'POST') {
    await validate(request, response);
    return;
  }
  if (path === '/api/config/convert' && request.method === 'POST') {
    await convertConfig(request, response);
    return;
  }
  if (path === '/api/media/optimize' && request.method === 'POST') {
    await convertMedia(request, response);
    return;
  }
  if (request.method === 'GET' && (path === '/api/tenor/search' || path === '/api/tenor/resolve')) {
    const query = new URL(request.url ?? '/', 'http://editor.local').searchParams;
    const search = path.endsWith('/search');
    const value = query.get(search ? 'q' : 'url')?.trim() ?? '';
    if (!value || value.length > (search ? 100 : 512)) {
      json(response, 422, false, search ? 'Введите запрос до 100 символов.' : 'Вставьте ссылку Tenor.');
      return;
    }
    try {
      const result = search ? { items: await searchTenor(value) } : { item: await resolveTenor(value) };
      response.writeHead(200, { 'Content-Type': mime.json, 'Cache-Control': 'no-store' });
      response.end(JSON.stringify(result));
    } catch (error) {
      json(response, 502, false, error instanceof Error ? error.message : 'Tenor временно недоступен.');
    }
    return;
  }
  const asset = editorAssets.get(path);
  if (asset && (request.method === 'GET' || request.method === 'HEAD')) {
    response.writeHead(200, {
      'Content-Type': asset.type,
      'Cache-Control': path === '/scalar.js' ? 'public, max-age=3600' : 'no-cache',
    });
    response.end(request.method === 'HEAD' ? undefined : asset.body);
    return;
  }
  if (asset || path === '/api/validate' || path === '/api/media/optimize' || path === '/api/config/convert') {
    response.setHeader('Allow', asset ? 'GET, HEAD' : 'POST');
    json(response, 405, false, 'Метод не поддерживается.');
    return;
  }
  json(response, 404, false, 'Страница не найдена.');
}

const { host, port } = readEditorEnvironment();
const server = createServer({ headersTimeout: 10_000, requestTimeout: 30_000 }, (request, response) => {
  void handle(request, response).catch((error: unknown) => {
    if (!response.destroyed && !response.headersSent) json(response, 500, false, 'Ошибка сервера.');
    else if (!response.writableEnded) response.destroy();
    if (!request.aborted) console.error(error);
  });
});
server.listen(port, host, () => console.info(`Редактор доступен на http://${host}:${port}`));
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => server.close());
}
