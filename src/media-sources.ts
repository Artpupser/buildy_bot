const tenorHosts = new Set(['media.tenor.com', 'media1.tenor.com']);

export function tenorGifUrl(value: string): URL | undefined {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && tenorHosts.has(url.host) && !url.username && !url.password
        && /^\/(?:m\/)?[a-zA-Z0-9_-]+\/[a-zA-Z0-9_.%~-]+\.gif$/i.test(url.pathname)) {
      url.hash = '';
      return url;
    }
  } catch {
    // Invalid values are reported by the caller.
  }
}
