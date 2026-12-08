import {
  BaseParser, BreakParser, DefineParser, FunctionTransformer, IfStatementParser, IncludesParser,
  Interpreter, IntersectionStatementParser, OrdinalFormatParser, RandomParser,
  RangeParser, ReplaceParser, SliceParser, StopParser, StrictVarsParser, StringFormatParser,
  StringTransformer, UnionStatementParser,
} from 'tagscript';
import type { Context } from 'tagscript';

export type TemplateEmbed = { title?: string; description?: string; color?: string };
export type PreviewContext = { user: string; server: string; channel: string; args: string; members: string };

export const snippets = ['{mention}', '{user}', '{user(id)}', '{server}', '{server(members)}',
  '{channel}', '{args}', '{random:да~нет}', '{if({args}==да):Согласен|Другой ответ}',
  '{=(имя):значение}', '{ord:{server(members)}}', '{embed(description):Текст}'] as const;

class EmbedPreview extends BaseParser {
  constructor() { super(['embed'], true, true); }

  parse(context: Context) {
    const key = context.tag.parameter?.toLowerCase();
    const embed = (context.response.keyValues as { embed: TemplateEmbed }).embed;
    const value = context.tag.payload ?? '';
    if (key === 'title' || key === 'description') embed[key] = value;
    else if (key === 'color' && /^#[\da-f]{6}$/i.test(value)) embed.color = value;
    else return null;
    return '';
  }
}

const engine = new Interpreter(new StrictVarsParser(), new DefineParser(), new RandomParser(), new RangeParser(),
  new IfStatementParser(), new UnionStatementParser(), new IntersectionStatementParser(), new BreakParser(),
  new StopParser(), new IncludesParser(), new ReplaceParser(), new SliceParser(), new OrdinalFormatParser(),
  new StringFormatParser(), new EmbedPreview());

const entity = (fallback: string, values: Record<string, string>) => new FunctionTransformer((tag) => {
  const name = tag.parameter;
  return name ? Object.hasOwn(values, name) ? values[name] : `{${tag.declaration}(${name})}` : fallback;
});

export async function previewTemplate(source: string, context: PreviewContext, base: TemplateEmbed = {}) {
  const embed = { ...base };
  const id = '100000000000000001';
  const user = entity(context.user, { id, name: context.user, proper: context.user, mention: `@${context.user}` });
  const result = await engine.run(source.slice(0, 7_000), {
    charLimit: 7000,
    tagLimit: 2000,
    keyValues: { embed },
    seedVariables: {
      user, target: user,
      mention: new StringTransformer(`@${context.user}`),
      server: entity(context.server, { name: context.server, members: context.members }),
      channel: entity(context.channel, { name: context.channel, mention: `#${context.channel}` }),
      args: new StringTransformer(context.args),
    },
  });
  return { text: result.body, embed, errors: result.errors.length };
}
