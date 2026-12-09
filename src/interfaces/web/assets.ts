import { readFile, readdir } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const mime = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
} as const;

const files = [
  ['/assets/emoji-catalog.json', 'emoji-catalog.json', mime.json],
  ['/reference', 'reference.html', mime.html],
  ['/reference.js', 'reference.js', mime.js],
] as const;
export const editorAssets = new Map<string, { type: string; body: Buffer | string }>(
  await Promise.all(files.map(async ([route, file, type]) => [
    route, { type, body: await readFile(new URL(`../../../editor/${file}`, import.meta.url)) },
  ] as const)),
);
const frontend = fileURLToPath(new URL('../../editor-ui/', import.meta.url));
const frontendFiles = await readdir(frontend, { recursive: true, withFileTypes: true });
await Promise.all(frontendFiles.filter((entry) => entry.isFile()).map(async (entry) => {
  const file = join(entry.parentPath, entry.name);
  const name = relative(frontend, file).split(sep).join('/');
  const type = name.endsWith('.html') ? mime.html : name.endsWith('.css') ? mime.css : mime.js;
  editorAssets.set(name === 'index.html' ? '/' : '/ui/' + name, { type, body: await readFile(file) });
}));
const scalar = new URL('./browser/standalone.js', import.meta.resolve('@scalar/api-reference'));
editorAssets.set('/scalar.js', { type: mime.js, body: await readFile(scalar) });
