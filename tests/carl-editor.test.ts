import { expect, test } from 'vitest';
import { previewTemplate } from '../editor/src/modules/carl-bot/tag-preview';
import { materializeConfig } from '../src/modules/configuration/config.normalizer.js';
import { parseConfig, serializeConfig } from '../src/modules/configuration/config.parser.js';

const context = { user: 'Алекс', server: 'Builder', channel: 'общий', args: 'да', members: '21' };

test('Carl-bot TagScript previews nested greeting variables and embed fields locally', async () => {
  const preview = await previewTemplate(
    'Привет, {mention}! {if({args}==да):{server}|Нет} {ord:{server(members)}} {embed(title):{user}}', context,
  );
  expect(preview.text).toBe('Привет, @Алекс! Builder 21st');
  expect(preview.embed.title).toBe('Алекс');
  expect(preview.errors).toBe(0);
});

test('Carl-bot command blocks remain source text in local preview', async () => {
  const source = '{command:ping}';
  expect((await previewTemplate(source, context)).text).toBe(source);
});

test('Carl-bot exports keep module drafts and validate Builder references', () => {
  const config = materializeConfig(parseConfig(`
version: 1
roles:
  staff: {name: Staff}
channels:
  news: {name: News, type: text}
carl-bot:
  modules:
    starboard:
      - name: Starboard
        channel: news
        roles: [staff]
        options: {stars: 5}
        settings: limit 5
    tags:
      - name: help
        script: 'Привет, {mention}!'
        embed: {title: Help, color: '#383d8b'}
`));
  expect(parseConfig(serializeConfig(config, 'toml').toString(), 'toml')).toEqual(config);
  const preset = config['carl-bot']?.modules?.starboard?.[0];
  if (!preset) throw new Error('Expected Starboard preset');
  expect(preset.options).toEqual({ stars: 5 });
  expect(preset.settings).toBe('limit 5');
  preset.channel = 'missing';
  expect(() => materializeConfig(config)).toThrow('missing');
});
