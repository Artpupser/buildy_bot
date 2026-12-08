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
  ['/form.js', 'form.js', mime.js],
  ['/static-workspace.js', 'static-workspace.js', mime.js],
  ['/discord-preview.js', 'discord-preview.js', mime.js],
  ['/emoji-picker.js', 'emoji-picker.js', mime.js],
  ['/assets/emoji-catalog.json', 'emoji-catalog.json', mime.json],
  ['/media-upload.js', 'media-upload.js', mime.js],
  ['/form-layout.js', 'form-layout.js', mime.js],
  ['/form-controls.js', 'form-controls.js', mime.js],
  ['/preview-tree.js', 'preview-tree.js', mime.js],
  ['/server-preview.js', 'server-preview.js', mime.js],
  ['/reorder.js', 'reorder.js', mime.js],
  ['/form-schema.js', 'form-schema.js', mime.js],
  ['/form-document.js', 'form-document.js', mime.js],
  ['/icons.js', 'icons.js', mime.js],
  ['/reference', 'reference.html', mime.html],
  ['/reference.js', 'reference.js', mime.js],
] as const;
export const editorAssets = new Map<string, { type: string; body: Buffer | string }>(
  await Promise.all(files.map(async ([route, file, type]) => [
    route, { type, body: await readFile(new URL(
      `../../../editor/${route.startsWith('/reference') || file === 'emoji-catalog.json' ? '' : 'legacy/'}${file}`, import.meta.url,
    )) },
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
const yamlBrowser = fileURLToPath(new URL('./browser/', import.meta.resolve('yaml/package.json')));
const modules = await readdir(yamlBrowser, { recursive: true, withFileTypes: true });
await Promise.all(modules.filter((entry) => entry.isFile() && entry.name.endsWith('.js')).map(async (entry) => {
  const file = join(entry.parentPath, entry.name);
  const route = relative(yamlBrowser, file).split(sep).join('/');
  editorAssets.set(`/assets/yaml/${route}`, { type: mime.js, body: await readFile(file) });
}));
editorAssets.set('/assets/role-resolver.js', { type: mime.js, body: await readFile(new URL('../../modules/resources/roles/role-resolver.js', import.meta.url)) });
editorAssets.set('/assets/inline-emoji.js', { type: mime.js, body: await readFile(new URL('../../modules/resources/emojis/inline-emoji.js', import.meta.url)) });
editorAssets.set('/assets/post-layout.js', { type: mime.js, body: await readFile(new URL('../../modules/resources/webhooks/post-layout.js', import.meta.url)) });
editorAssets.set('/assets/markdown-it.js', { type: mime.js, body: await readFile(new URL(import.meta.resolve('markdown-it/browser'))) });
const scalar = new URL('./browser/standalone.js', import.meta.resolve('@scalar/api-reference'));
editorAssets.set('/scalar.js', { type: mime.js, body: await readFile(scalar) });
