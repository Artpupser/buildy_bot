export function rewriteOutsideCode(text: string, patterns: RegExp, rewrite: (token: string) => string) {
  const tokens = new RegExp(String.raw`\\[^\n]|\x60+|\n|(?:${patterns.source})`, patterns.unicode ? 'gu' : 'g');
  let code = 0;
  let fenced = false;
  return text.replace(tokens, (token: string, ...args: unknown[]) => {
    const offset = args.at(-2) as number;
    if (token.startsWith('\\')) return token;
    if (token === '\n') {
      if (!fenced) code = 0;
      return token;
    }
    if (!token.startsWith('`')) return code ? token : rewrite(token);
    const start = text.lastIndexOf('\n', offset - 1) + 1;
    const lineStart = /^ {0,3}$/.test(text.slice(start, offset));
    if (fenced && lineStart && token.length >= code) {
      code = 0;
      fenced = false;
    } else if (!fenced && token.length === code) code = 0;
    else if (!code) {
      code = token.length;
      fenced = lineStart && code >= 3;
    }
    return token;
  });
}
