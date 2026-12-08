export function asDataUri(mime: string, bytes: Buffer) {
  return `data:${mime};base64,${bytes.toString('base64')}`;
}

export function decodeDataUri(uri: string) {
  const separator = uri.indexOf(';base64,');
  const mime = uri.slice(5, separator);
  const bytes = Buffer.from(uri.slice(separator + 8), 'base64');
  return { mime, bytes };
}
