import { defaultTreeAdapter as tree, parse } from 'parse5';
import type { DefaultTreeAdapterTypes as Html } from 'parse5';
import { readBounded } from './files.js';
import { tenorGifUrl } from './media-sources.js';

const origin = 'https://tenor.com';
interface Gif {
  page: string;
  gif: string;
  title: string;
}
const searchCache = new Map<string, { expires: number; items: Gif[] }>();

function* elements(node: Html.Node): Generator<Html.Element> {
  const stack = [node];
  while (stack.length) {
    const current = stack.pop();
    if (!current) break;
    if (tree.isElementNode(current)) yield current;
    if ('childNodes' in current) {
      for (let index = current.childNodes.length - 1; index >= 0; index--) {
        const child = current.childNodes[index];
        if (child) stack.push(child);
      }
    }
  }
}

function attribute(element: Html.Element, name: string) {
  return element.attrs.find((attribute) => attribute.name === name)?.value;
}

function postUrl(value: string) {
  try {
    const url = new URL(value, origin);
    if (url.origin === origin && !url.username && !url.password && /^\/view\/[\p{L}\p{N}%_-]{1,250}$/u.test(url.pathname)) {
      return new URL(url.pathname, origin);
    }
  } catch {
    // Invalid links are handled by the caller.
  }
}

async function publicPage(url: URL) {
  const response = await fetch(url, {
    redirect: 'error', signal: AbortSignal.timeout(10_000),
    headers: { accept: 'text/html', 'accept-language': 'ru,en;q=0.8' },
  });
  if (!response.ok) throw new Error(`Публичная страница Tenor вернула HTTP ${response.status}.`);
  return parse((await readBounded(response, 2 * 1024 * 1024)).toString('utf8'));
}

function imageFrom(node: Html.Node) {
  for (const element of elements(node)) {
    if (element.tagName !== 'img') continue;
    const url = tenorGifUrl(attribute(element, 'src') ?? '');
    if (url) return { gif: url.href, title: attribute(element, 'alt')?.trim().slice(0, 100) || 'GIF из Tenor' };
  }
}

export function tenorSearchPage(query: string) {
  const slug = query.trim().replace(/\s+/gu, '-');
  return new URL(`/search/${encodeURIComponent(slug)}-gifs`, origin);
}

export async function searchTenor(query: string): Promise<Gif[]> {
  const url = tenorSearchPage(query);
  const cached = searchCache.get(url.href);
  if (cached && cached.expires > Date.now()) return cached.items;
  const page = await publicPage(url);
  const results = new Map<string, Gif>();
  for (const element of elements(page)) {
    if (element.tagName !== 'a') continue;
    const link = postUrl(attribute(element, 'href') ?? '');
    if (!link || results.has(link.href)) continue;
    const media = imageFrom(element);
    if (media) results.set(link.href, { page: link.href, ...media });
    if (results.size >= 24) break;
  }
  const items = [...results.values()];
  if (searchCache.size >= 48) searchCache.delete(searchCache.keys().next().value ?? '');
  searchCache.set(url.href, { expires: Date.now() + 5 * 60_000, items });
  return items;
}

export async function resolveTenor(value: string): Promise<Gif> {
  const direct = tenorGifUrl(value);
  if (direct) return { gif: direct.href, page: direct.href, title: 'GIF из Tenor' };
  const url = postUrl(value);
  if (!url) throw new Error('Вставьте ссылку на пост или прямую GIF-ссылку Tenor.');
  const page = await publicPage(url);
  const metadata = new Map<string, string>();
  for (const element of elements(page)) {
    if (element.tagName !== 'meta') continue;
    const key = attribute(element, 'property');
    const value = attribute(element, 'content');
    if (key && value) metadata.set(key, value);
  }
  const image = tenorGifUrl(metadata.get('og:image') ?? '');
  if (!image) throw new Error('Страница не содержит ссылки на GIF. Вставьте прямую ссылку из Tenor.');
  return { page: url.href, gif: image.href, title: metadata.get('og:title')?.slice(0, 100) || 'GIF из Tenor' };
}
