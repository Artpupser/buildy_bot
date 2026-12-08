import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DiscordAPIError, Routes } from 'discord.js';
import type { APIRole, Guild } from 'discord.js';
import { zipSync } from 'fflate';
import { expect, test } from 'vitest';
import { Builder } from '../src/builder.js';
import { inspectCarlBot } from '../src/carl-bot.js';
import { packConfig, unpackConfig } from '../src/config-archive.js';
import { configFormats, parseConfig, serializeConfig } from '../src/config-formats.js';
import { materializeConfig } from '../src/config.js';
import { planMigrations } from '../src/guild-migrations.js';
import { Ledger } from '../src/state.js';

const guildId = '123456789012345678';
const channelId = '223456789012345678';
const roleId = '323456789012345678';
const source = `version: 1
guild:
  description: null
channels:
  news: {name: Новости, type: text, topic: null}
roles:
  readers: {name: Читатели}
migrations:
  channels: {news: "${channelId}"}
  roles: {readers: "${roleId}"}
`;

test('all formats and ZIP round-trip with explicit null and Discord IDs', async () => {
  const config = materializeConfig(parseConfig(source));
  for (const format of configFormats) {
    expect(parseConfig(serializeConfig(config, format).toString(), format)).toEqual(config);
    expect(await unpackConfig(packConfig(config, { format, zip: true }), 'zip')).toEqual(config);
  }
  expect(serializeConfig(config, 'yml', true).length).toBeLessThan(serializeConfig(config).length);
});

test('ZIP materializes Markdown and rejects over-limit expanded content', async () => {
  const template = `version: 1
channels:
  news:
    name: news
    type: text
    static: {rules: {webhook: posts, content: {markdown: rules.md}}}
webhooks: {posts: {name: Posts, channel: news}}
`;
  const archive = Buffer.from(zipSync({ 'builder.yml': Buffer.from(template), 'rules.md': Buffer.from('Правила') }));
  expect((await unpackConfig(archive, 'zip')).channels?.news?.static?.rules?.content).toEqual({ text: 'Правила' });
  const oversized = Buffer.from(zipSync({ 'builder.yml': Buffer.from(source), 'big.md': new Uint8Array(8 * 1024 * 1024) }));
  await expect(unpackConfig(oversized, 'zip')).rejects.toThrow('8 МиБ');
});

test('explicit migration patches live channel and role IDs and is safe to restore', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'builder-test-'));
  const channel = { id: channelId, name: 'before', type: 0, position: 0, topic: null };
  const role = { id: roleId, name: 'before', position: 1, managed: false };
  const guildRow = { id: guildId, features: [], description: null };
  const writes: string[] = [];
  const guild = {
    id: guildId,
    client: { rest: {
      get: async (route: string) => {
        if (route === Routes.guild(guildId)) return guildRow;
        if (route === Routes.guildChannels(guildId)) return [channel];
        if (route === Routes.guildRoles(guildId)) return [role];
        throw Error(route);
      },
      patch: async (route: string, { body }: { body: { name?: string } }) => {
        writes.push(route);
        if (route === Routes.channel(channelId)) {
          channel.name = body.name ?? channel.name;
          return channel;
        }
        if (route === Routes.guildRole(guildId, roleId)) {
          role.name = body.name ?? role.name;
          return role;
        }
        throw Error(route);
      },
      post: async () => { throw Error('unexpected resource creation'); },
    } },
  } as unknown as Guild;
  try {
    const builder = new Builder(directory);
    const config = builder.validate(source, new Map());
    await builder.apply(guild, config, false);
    await builder.restore(guild, false);
    expect(writes).toEqual([Routes.guildRole(guildId, roleId), Routes.channel(channelId)]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('migration preflight validates types and preserves tracked post IDs on a new key', async () => {
  const config = parseConfig(source);
  const ledger = new Ledger({
    version: 1, posts: { 'old/rules': { webhook: '123', messages: ['456'] } },
    bindings: { channels: { old: channelId } }, replacements: {},
  }, async () => {});
  const snapshot = {
    roles: [{ id: roleId, managed: false }] as APIRole[],
    channels: [{ id: channelId, name: 'old', type: 0, position: 0 }],
  };
  await ledger.migrate(planMigrations(guildId, config, ledger, snapshot));
  expect(ledger.id('channels', 'news')).toBe(channelId);
  expect(ledger.id('channels', 'old')).toBeUndefined();
  expect(ledger.data.posts['news/rules']?.messages).toEqual(['456']);
  expect(() => planMigrations(guildId, config, ledger, {
    ...snapshot, channels: [{ ...snapshot.channels[0]!, type: 2 }],
  })).toThrow('сохраните тип');
  delete config.migrations;
  config.origin = { guild: guildId, channels: { news: channelId } };
  const clean = new Ledger({ version: 1, posts: {}, bindings: {}, replacements: {} }, async () => {});
  expect(planMigrations(guildId, config, clean, snapshot)).toEqual([{ kind: 'channels', key: 'news', id: channelId }]);
  expect(planMigrations('423456789012345678', config, clean, snapshot)).toEqual([]);
});

test('Carl-bot checks only its guild member and supplies a manual dashboard handoff', async () => {
  const config = parseConfig(source);
  config['carl-bot'] = {
    moderation: { role: 'readers', 'log-channel': 'news' }, autoroles: ['readers'],
    welcome: { channel: 'news', message: 'Добро пожаловать!' },
  };
  materializeConfig(config);
  const ledger = new Ledger({
    version: 1, bindings: { channels: { news: channelId }, roles: { readers: roleId } }, posts: {}, replacements: {},
  }, async () => {});
  let installed = false;
  const guild = { id: guildId, client: { rest: { get: async (route: string) => {
    expect(route).toBe(Routes.guildMember(guildId, '235148962103951360'));
    if (!installed) throw new DiscordAPIError({ message: 'Unknown Member' }, 10007, 404, 'GET', 'https://discord.com/api/test', {});
    return {};
  } } } } as unknown as Guild;
  expect(await inspectCarlBot(guild, config, ledger)).toContain('не установлен');
  installed = true;
  const result = await inspectCarlBot(guild, config, ledger);
  expect(result).toContain(`<#${channelId}>`);
  expect(result).toContain(`<@&${roleId}>`);
  expect(result).toContain(`https://carl.gg/dashboard/${guildId}`);
});
