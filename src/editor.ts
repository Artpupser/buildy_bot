import { readFile, readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import { resolveTenor, searchTenor } from './tenor.js';
import { configSchema, fileLimit, materializeConfig, parseConfig } from './config.js';
import { mediaInputLimit, mediaProfiles, optimizeMedia } from './media-optimize.js';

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
    info: { title: 'Конфигурация Discord Builder', version: '1' },
    paths: {
      '/api/validate': {
        post: {
          operationId: 'validateConfig',
          summary: 'Проверить YAML',
          description: 'Проверяет формат и ссылки между объектами конфигурации. Discord и содержимое Markdown-вложений проверяются при применении ботом.',
          requestBody: {
            required: true,
            content: {
              'application/yaml': { schema: { $ref: '#/components/schemas/Config' } },
              'application/json': { schema: { $ref: '#/components/schemas/Config' } },
            },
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

const mime = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
} as const;

const files = [
  ['/', 'index.html', mime.html],
  ['/editor.css', 'editor.css', mime.css],
  ['/editor.js', 'editor.js', mime.js],
  ['/draft-cache.js', 'draft-cache.js', mime.js],
  ['/ai-prompt.js', 'ai-prompt.js', mime.js],
  ['/form.js', 'form.js', mime.js],
  ['/static-workspace.js', 'static-workspace.js', mime.js],
  ['/discord-preview.js', 'discord-preview.js', mime.js],
  ['/emoji-picker.js', 'emoji-picker.js', mime.js],
  ['/assets/emoji-catalog.json', 'emoji-catalog.json', mime.json],
  ['/media-upload.js', 'media-upload.js', mime.js],
  ['/static-workspace.css', 'static-workspace.css', mime.css],
  ['/form-layout.js', 'form-layout.js', mime.js],
  ['/form-controls.js', 'form-controls.js', mime.js],
  ['/preview-tree.js', 'preview-tree.js', mime.js],
  ['/reorder.js', 'reorder.js', mime.js],
  ['/form-schema.js', 'form-schema.js', mime.js],
  ['/form-document.js', 'form-document.js', mime.js],
  ['/icons.js', 'icons.js', mime.js],
  ['/reference', 'reference.html', mime.html],
  ['/reference.js', 'reference.js', mime.js],
] as const;
const assets = new Map<string, { type: string; body: Buffer | string }>(
  await Promise.all(files.map(async ([route, file, type]) => [
    route, { type, body: await readFile(new URL(`../editor/${file}`, import.meta.url)) },
  ] as const)),
);
const yamlBrowser = fileURLToPath(new URL('./browser/', import.meta.resolve('yaml/package.json')));
const modules = await readdir(yamlBrowser, { recursive: true, withFileTypes: true });
await Promise.all(modules.filter((entry) => entry.isFile() && entry.name.endsWith('.js')).map(async (entry) => {
  const file = join(entry.parentPath, entry.name);
  const route = relative(yamlBrowser, file).split(sep).join('/');
  assets.set(`/assets/yaml/${route}`, { type: mime.js, body: await readFile(file) });
}));
assets.set('/assets/role-resolver.js', { type: mime.js, body: await readFile(new URL('./role-resolver.js', import.meta.url)) });
assets.set('/assets/inline-emoji.js', { type: mime.js, body: await readFile(new URL('./inline-emoji.js', import.meta.url)) });
assets.set('/assets/markdown-it.js', { type: mime.js, body: await readFile(new URL(import.meta.resolve('markdown-it/browser'))) });
const scalar = new URL('./browser/standalone.js', import.meta.resolve('@scalar/api-reference'));
assets.set('/scalar.js', { type: mime.js, body: await readFile(scalar) });
assets.set('/openapi.json', { type: mime.json, body: JSON.stringify(openApiDocument()) });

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
  if (!contentType || !['application/yaml', 'text/yaml', 'application/json'].includes(contentType)) {
    request.resume();
    json(response, 415, false, 'Передайте YAML или JSON.');
    return;
  }
  const body = await readBody(request, fileLimit);
  if (!body) {
    request.resume();
    json(response, 413, false, 'Файл превышает 8 МиБ.');
    return;
  }
  try {
    const source = new TextDecoder('utf-8', { fatal: true }).decode(body);
    materializeConfig(parseConfig(source), undefined, undefined);
    json(response, 200, true);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Ошибка проверки YAML.';
    json(response, 422, false, message.slice(0, 3_000));
  }
}

let activeMediaUploads = 0;

async function convertMedia(request: IncomingMessage, response: ServerResponse) {
  const query = new URL(request.url ?? '/', 'http://editor.local').searchParams;
  const profile = mediaProfiles.find((item) => item === query.get('profile'));
  if (!profile || request.headers['content-type'] !== 'application/octet-stream') {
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
    const result = await optimizeMedia(bytes, profile);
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
  const asset = assets.get(path);
  if (asset && (request.method === 'GET' || request.method === 'HEAD')) {
    response.writeHead(200, {
      'Content-Type': asset.type,
      'Cache-Control': path === '/scalar.js' ? 'public, max-age=3600' : 'no-cache',
    });
    response.end(request.method === 'HEAD' ? undefined : asset.body);
    return;
  }
  if (asset || path === '/api/validate' || path === '/api/media/optimize') {
    response.setHeader('Allow', asset ? 'GET, HEAD' : 'POST');
    json(response, 405, false, 'Метод не поддерживается.');
    return;
  }
  json(response, 404, false, 'Страница не найдена.');
}

const host = process.env.BUILDER_EDITOR_HOST || '127.0.0.1';
const port = Number(process.env.BUILDER_EDITOR_PORT || 8080);
if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('BUILDER_EDITOR_PORT должен быть от 1 до 65535.');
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
