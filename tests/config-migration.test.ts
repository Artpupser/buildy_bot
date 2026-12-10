import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Collection, ComponentType, DiscordAPIError, GuildFeature, MessageFlags, RESTJSONErrorCodes, Routes, WebhookType } from 'discord.js';
import type { APIRole, Guild } from 'discord.js';
import { zipSync } from 'fflate';
import { expect, test, vi } from 'vitest';
import { ApplyProgress } from '../src/core/types/apply-progress.js';
import { Builder } from '../src/modules/builder/builder.service.js';
import { renderDiscordMarkdown } from '../editor/src/modules/configuration/discord-markdown';
import { channelOptions, exportChannelOptions } from '../src/modules/resources/channels/channel-options.js';
import { createPostChannelLookup, rewritePostChannels } from '../src/modules/resources/channels/post-channel-references.js';
import { applyRoleOrder, orderedGuildRoles } from '../src/modules/resources/roles/role.resource.js';
import { publishStatic } from '../src/modules/resources/webhooks/post.resource.js';
import { inspectCarlBot } from '../src/modules/resources/features/carl-bot.js';
import { packConfig, unpackConfig } from '../src/modules/configuration/config.archive.js';
import { configFormats, parseConfig, serializeConfig } from '../src/modules/configuration/config.parser.js';
import { materializeConfig } from '../src/modules/configuration/config.normalizer.js';
import { planMigrations } from '../src/modules/configuration/migrations/guild-migrations.js';
import { fillResourceIds } from '../src/modules/configuration/migrations/fill-resource-ids.js';
import { readResourceIds } from '../src/modules/configuration/migrations/resource-id-map.js';
import { parseConfigValue } from '../src/shared/utils/config-codec.js';
import { buildConfigPrompt } from '../editor/src/modules/workspace/ai-prompt';
import { Ledger } from '../src/modules/state/state.service.js';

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
  const config = materializeConfig(parseConfig(source.replace('description: null', 'description: null\n  features: []') + `
everyone:
  permissions: {}
'carl-bot':
  modules:
    greetings:
      - name: "Привет: участник"
        script: "{embed(color):#5865f2}"
        roles: [readers]
`));
  for (const format of configFormats) {
    expect(parseConfig(serializeConfig(config, format).toString(), format)).toEqual(config);
    expect(await unpackConfig(packConfig(config, { format, zip: true }), 'zip')).toEqual(config);
  }
  expect(serializeConfig(config, 'yml', true).length).toBeLessThan(serializeConfig(config).length);
  const compactKdl = serializeConfig(config, 'kdl', true);
  expect(compactKdl.length).toBeLessThan(serializeConfig(config, 'kdl').length);
  expect(parseConfig(compactKdl.toString(), 'kdl')).toEqual(config);
});

test('exports Discord ID dictionaries and fills only unambiguous editable resources', async () => {
  const catId = '423456789012345678';
  const duplicateId = '523456789012345678';
  const duplicateId2 = '623456789012345678';
  const integrationId = '723456789012345678';
  const savedId = '823456789012345678';
  const rest = {
    get: vi.fn(async (route: string) => {
      if (route === Routes.guildChannels(guildId)) return [
        { id: catId, name: 'Раздел' }, { id: channelId, name: 'новости' },
        { id: duplicateId, name: 'дубликат' }, { id: duplicateId2, name: 'дубликат' },
      ];
      if (route === Routes.guildRoles(guildId)) return [
        { id: guildId, name: '@everyone' }, { id: roleId, name: 'Читатель' },
        { id: integrationId, name: 'Интеграция', managed: true },
      ];
      throw Error(route);
    }),
  };
  const guild = { id: guildId, client: { rest } } as unknown as Guild;
  const toon = (await new Builder(tmpdir()).exportIds(guild)).toString();
  expect(rest.get).toHaveBeenCalledTimes(2);
  expect(readResourceIds(toon)).toEqual({
    channels: { Раздел: catId, новости: channelId, дубликат: [duplicateId, duplicateId2] },
    roles: { '@everyone': guildId, Читатель: roleId, Интеграция: integrationId },
    protected_roles: [guildId, integrationId],
  });

  const draft = `# Keep this comment
version: 1
channels:
  section: {name: Раздел, type: category}
  news: {name: новости, type: text, parent: section}
  duplicate: {name: дубликат, type: text}
  absent: {name: другой, type: voice}
roles:
  readers: {template: reader}
  integration: {name: Интеграция}
  another: {name: Другая, id: "${savedId}"}
virtual-roles:
  reader: {name: Читатель}
`;
  const filled = fillResourceIds(draft, toon);
  expect(filled.stats).toEqual({ assigned: 3, existing: 1, missing: 1, ambiguous: 1, protected: 1 });
  expect(filled.yaml).toContain('# Keep this comment');
  const config = parseConfig(filled.yaml);
  expect(config.channels?.section?.id).toBe(catId);
  expect(config.channels?.news?.id).toBe(channelId);
  expect(config.channels?.duplicate?.id).toBeUndefined();
  expect(config.roles?.readers?.id).toBe(roleId);
  expect(config.roles?.another?.id).toBe(savedId);
  expect(config.roles?.integration?.id).toBeUndefined();
  expect(fillResourceIds(filled.yaml, toon).yaml).toBe(filled.yaml);
});

test.each(configFormats)('prompt uses %s for the instructions and the structured draft', (format) => {
  const models = { Config: { type: 'object' } };
  const prompt = buildConfigPrompt('Переименуй канал', source, models, format);
  expect(parseConfigValue(prompt, format)).toMatchObject({
    instructions: expect.arrayContaining([expect.stringContaining(`builder.${format}`)]),
    task: 'Переименуй канал',
    current_config: { version: 1, guild: { description: null }, channels: { news: { name: 'Новости' } } },
    schema: { components: { schemas: models } },
  });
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

test.each(['old migration', 'inline ID', 'missing ID', 'missing ID and name'] as const)('%s reconciles channels and roles and is safe to restore', async (scenario) => {
  const absent = '423456789012345678';
  const fallback = scenario === 'missing ID' || scenario === 'missing ID and name';
  const discordId = (id: string) => fallback ? absent : id;
  const inlineSource = `version: 1
guild:
  description: null
channels:
  news: {id: "${discordId(channelId)}", name: Новости, type: text, topic: null, on-change: recreate}
roles:
  readers: {id: "${discordId(roleId)}", name: Читатели, mentionable: true}
`;
  const directory = await mkdtemp(join(tmpdir(), 'builder-test-'));
  const channel = { id: channelId, name: scenario === 'missing ID' ? 'Новости' : 'before', type: 0, position: 0, topic: scenario === 'missing ID' ? 'old topic' : null };
  const role = { id: roleId, name: scenario === 'missing ID' ? 'Читатели' : 'before', position: 1, managed: false, mentionable: false };
  const guildRow = { id: guildId, features: [], description: null };
  const writes: string[] = [];
  const channels = scenario === 'missing ID and name' ? [] : [channel];
  const roles = scenario === 'missing ID and name' ? [] : [role];
  const guild = {
    id: guildId,
    client: { rest: {
      get: async (route: string) => {
        if (route === Routes.guild(guildId)) return guildRow;
        if (route === Routes.guildChannels(guildId)) return [...channels];
        if (route === Routes.guildRoles(guildId)) return [...roles];
        throw Error(route);
      },
      patch: async (route: string, { body }: { body: { name?: string; topic?: string | null; mentionable?: boolean } }) => {
        writes.push(route);
        if (route === Routes.channel(channelId)) {
          channel.name = body.name ?? channel.name;
          if (body.topic !== undefined) channel.topic = body.topic;
          return channel;
        }
        if (route === Routes.guildRole(guildId, roleId)) {
          role.name = body.name ?? role.name;
          role.mentionable = body.mentionable ?? role.mentionable;
          return role;
        }
        throw Error(route);
      },
      post: async (route: string, { body }: { body: { name: string; mentionable?: boolean } }) => {
        if (scenario !== 'missing ID and name') throw Error('unexpected resource creation');
        writes.push(route);
        if (route === Routes.guildChannels(guildId)) {
          Object.assign(channel, body);
          channels.push(channel);
          return channel;
        }
        if (route === Routes.guildRoles(guildId)) {
          Object.assign(role, body);
          roles.push(role);
          return role;
        }
        throw Error(route);
      },
    } },
  } as unknown as Guild;
  try {
    const builder = new Builder(directory);
    const config = builder.validate(scenario === 'old migration' ? source : inlineSource, new Map());
    await builder.apply(guild, config, false);
    await builder.restore(guild, false);
    expect(writes).toEqual(scenario === 'missing ID and name'
      ? [Routes.guildRoles(guildId), Routes.guildChannels(guildId)]
      : [Routes.guildRole(guildId, roleId), Routes.channel(channelId)]);
    expect(channel.name).toBe('Новости');
    expect(role.name).toBe('Читатели');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test.each(['applied', 'forbidden', 'protected tie'] as const)('role order %s never prevents guild settings', async (scenario) => {
  const directory = await mkdtemp(join(tmpdir(), 'builder-role-order-'));
  const other = '423456789012345678';
  const botRole = '393456789012345678';
  const bot = '623456789012345678';
  const guildRow = { id: guildId, name: 'Before', features: [] };
  const roles = [
    { id: guildId, position: 0 },
    { id: roleId, position: 4, name: 'Readers' },
    { id: other, position: scenario === 'protected tie' ? 10 : 8, name: 'Writers' },
    { id: botRole, position: 10, name: 'buildy', managed: true },
  ];
  const patch = vi.fn(async (route: string, { body }: { body: unknown }) => {
    if (route === Routes.guild(guildId)) return Object.assign(guildRow, body);
    if (route !== Routes.guildRoles(guildId)) throw Error(route);
    if (scenario === 'forbidden') {
      throw new DiscordAPIError({ message: 'Missing Permissions' }, 50013, 403, 'PATCH', 'https://discord.com/api/test', {});
    }
    const positions = body as { id: string; position: number }[];
    return roles.map((role) => ({ ...role, position: positions.find(({ id }) => id === role.id)?.position ?? role.position }));
  });
  const guild = { id: guildId, client: { user: { id: bot }, rest: {
    get: async (route: string) => {
      if (route === Routes.guild(guildId)) return guildRow;
      if (route === Routes.guildChannels(guildId)) return [];
      if (route === Routes.guildRoles(guildId)) return roles;
      if (route === Routes.guildMember(guildId, bot)) return { roles: [botRole] };
      throw Error(route);
    },
    patch,
  } } } as unknown as Guild;
  try {
    const builder = new Builder(directory);
    const config = builder.validate(`version: 1
guild: {name: Updated server}
roles:
  readers: {id: "${roleId}", name: Readers, position: 2}
  writers: {id: "${other}", name: Writers, position: 1}
`, new Map());
    const progress = new ApplyProgress();
    await builder.apply(guild, config, false, progress);
    const orderWrites = patch.mock.calls.filter(([route]) => route === Routes.guildRoles(guildId));
    expect(orderWrites.map(([, { body }]) => body)).toEqual(scenario === 'protected tie' ? [] : [
      [{ id: other, position: 4 }, { id: roleId, position: 8 }],
    ]);
    expect(progress.stages.find(({ label }) => label === 'Порядок ролей')?.status).toBe(scenario === 'applied' ? 'done' : 'skipped');
    expect(guildRow.name).toBe('Updated server');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test.each([
  RESTJSONErrorCodes.FeatureTemporarilyDisabledServerSide,
  RESTJSONErrorCodes.MissingPermissions,
])('apply isolates optional capabilities and classifies Discord rejection %d', async (errorCode) => {
  const directory = await mkdtemp(join(tmpdir(), 'builder-capability-'));
  const guildRow = {
    id: guildId, name: 'Before', features: [GuildFeature.Banner, GuildFeature.Community],
    banner: null, splash: null, discovery_splash: null,
  };
  const writes: [string, Record<string, unknown>][] = [];
  const guild = { id: guildId, client: { rest: {
    get: async (route: string) => {
      if (route === Routes.guild(guildId)) return guildRow;
      if (route === Routes.guildChannels(guildId)) return [];
      if (route === Routes.guildRoles(guildId)) return [{ id: roleId, name: 'Before', managed: false, icon: null }];
      if (route === Routes.guildWidgetSettings(guildId)) return { enabled: false, channel_id: null };
      throw Error(route);
    },
    patch: async (route: string, { body }: { body: Record<string, unknown> }) => {
      writes.push([route, Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined))]);
      if ('banner' in body) throw new DiscordAPIError(
        { message: 'Unavailable', code: errorCode }, errorCode, 403, 'PATCH', 'https://discord.com/api/test', {},
      );
      if (route === Routes.guild(guildId)) return Object.assign(guildRow, body);
      return body;
    },
  } } } as unknown as Guild;
  const image = 'data:image/png;base64,AA==';
  try {
    const builder = new Builder(directory);
    const config = builder.validate(`version: 1
guild:
  name: Updated server
  splash: ${image}
  banner: ${image}
  discoverable: true
  discovery_splash: ${image}
roles:
  readers: {id: "${roleId}", name: Updated role, icon: "${image}"}
widget: {enabled: true, channel: null}
`, new Map());
    const progress = new ApplyProgress();
    const applying = builder.apply(guild, config, false, progress);
    const limited = errorCode === RESTJSONErrorCodes.FeatureTemporarilyDisabledServerSide;
    if (limited) await applying;
    else await expect(applying).rejects.toThrow('50013');

    expect(writes).toEqual([
      [Routes.guildRole(guildId, roleId), { name: 'Updated role' }],
      [Routes.guild(guildId), { name: 'Updated server' }],
      [Routes.guildWidgetSettings(guildId), { enabled: true, channel_id: null }],
      [Routes.guild(guildId), { features: [GuildFeature.Banner, GuildFeature.Community, GuildFeature.Discoverable] }],
      [Routes.guild(guildId), { banner: image }],
      ...(limited ? [[Routes.guild(guildId), { discovery_splash: image }]] : []),
    ]);
    const stages = new Map(progress.stages.map((stage) => [stage.label, stage]));
    expect(stages.get('Значки ролей')).toMatchObject({ status: 'skipped', detail: expect.stringContaining('ROLE_ICONS') });
    expect(stages.get('Баннер сервера')).toMatchObject(limited
      ? { status: 'skipped', detail: expect.stringContaining('40006') } : { status: 'failed' });
    if (limited) {
      expect(stages.get('Фон приглашения')).toMatchObject({ status: 'skipped', detail: expect.stringContaining('INVITE_SPLASH') });
      expect(stages.get('Фон «Путешествий»')).toMatchObject({ status: 'done' });
    }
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

test('post references resolve by name or tag and respect Markdown code and message links', () => {
  const alternate = '423456789012345678';
  const originId = '523456789012345678';
  const lookup = createPostChannelLookup([
    { key: 'roles', name: '🎭・Роли', id: channelId, tag: 'roles' },
    { key: 'news', name: 'Новости', id: alternate },
  ]);
  const oldLink = `https://discord.com/channels/${guildId}/${originId}`;
  const input = [
    '{{channel:🎭・роли}} {{channel:@roles}} #новости', `<#${originId}> [Роли](${oldLink})`,
    '`{{channel:missing}}`', `[Сообщение](${oldLink}/${roleId})`,
  ].join('\n');
  expect(rewritePostChannels(input, lookup, new Map([[originId, channelId]]), guildId)).toBe([
    `<#${channelId}> <#${channelId}> <#${alternate}>`,
    `<#${channelId}> [Роли](https://discord.com/channels/${guildId}/${channelId})`,
    '`{{channel:missing}}`', `[Сообщение](${oldLink}/${roleId})`,
  ].join('\n'));
  expect(() => rewritePostChannels('{{channel:общий}}', createPostChannelLookup([
    { key: 'a', name: 'общий', id: channelId }, { key: 'b', name: 'общий', id: alternate },
  ]), new Map(), guildId)).toThrow('несколько совпадений');
  expect(renderDiscordMarkdown(`{{channel:news}} <#${alternate}>`, {}, {
    news: { name: 'Новости', id: alternate },
  })).toContain('<span class="discord-channel-link">#Новости</span>');
});

test('tracked posts move to large galleries in place and use live channel IDs', async () => {
  const author = '423456789012345678';
  const hookId = '523456789012345678';
  const postId = '623456789012345678';
  const old = '723456789012345678';
  const gif = 'https://media.tenor.com/abc123/example.gif';
  const config = materializeConfig(parseConfig(`version: 1
channels:
  news:
    name: Новости
    type: text
    static:
      welcome:
        webhook: posts
        content: {text: 'Смотрите {{channel:Роли}} и <#${old}>'}
        gifs: [${gif}]
        image-placement: thumbnail
  roles:
    name: Роли
    type: text
webhooks:
  posts: {name: Builder posts, channel: news}
`));
  const ledger = new Ledger({
    version: 1, bindings: { channels: { news: channelId, roles: roleId }, webhooks: { posts: hookId } },
    posts: { 'news/welcome': { webhook: hookId, messages: [postId] } },
    channelAliases: { [old]: 'roles' }, replacements: {},
  }, async () => {});
  const components = [
    { type: ComponentType.MediaGallery, items: [{ media: { url: gif }, description: 'GIF из Tenor' }] },
    { type: ComponentType.TextDisplay, content: `Смотрите <#${roleId}> и <#${roleId}>` },
  ];
  let migrated = false;
  const patch = vi.fn(async () => { migrated = true; });
  const hook = {
    id: hookId, token: 'test-token', type: WebhookType.Incoming, owner: { id: author },
    name: 'Builder posts', channelId, client: { rest: { patch } },
    fetchMessage: async () => ({ flags: { has: () => migrated }, components: components.map((item) => ({ toJSON: () => item })) }),
    editMessage: vi.fn(), send: vi.fn(), deleteMessage: vi.fn(),
  };
  const guild = { id: guildId, client: { user: { id: author } },
    fetchWebhooks: async () => new Collection([[hookId, hook]]) } as unknown as Guild;
  const channels = [
    { id: channelId, name: 'Новости', type: 0, position: 0 },
    { id: roleId, name: 'Роли', type: 0, position: 1 },
  ];
  await publishStatic(guild, config, ledger, (text) => text, channels);
  await publishStatic(guild, config, ledger, (text) => text, channels);
  expect(patch).toHaveBeenCalledExactlyOnceWith(Routes.webhookMessage(hookId, hook.token, postId), {
    auth: false, query: new URLSearchParams({ with_components: 'true' }),
    body: {
      content: null, embeds: null, flags: MessageFlags.IsComponentsV2, components, allowed_mentions: { parse: [] },
    },
  });
  expect(hook.send).not.toHaveBeenCalled();
  expect(hook.editMessage).not.toHaveBeenCalled();
  expect(hook.deleteMessage).not.toHaveBeenCalled();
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
  expect(result).toMatchObject({ status: 'manual' });
  if (typeof result !== 'object') throw new Error('Expected manual handoff');
  expect(result.detail).toContain(`<#${channelId}>`);
  expect(result.detail).toContain(`<@&${roleId}>`);
  expect(result.detail).toContain('/autorole add');
  expect(result.detail).toContain('/greetings welcome_channel');
  expect(result.detail).toContain(`https://carl.gg/dashboard/${guildId}`);
  const progress = new ApplyProgress();
  await progress.run('Carl-bot', () => result, (outcome) => outcome);
  expect(progress.stages).toEqual([{ label: 'Carl-bot', status: 'manual', detail: result.detail }]);
});

test('plan reads and validates the same migration without editing Discord or saving state', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'builder-plan-'));
  const configAttachments = {
    config: { name: 'builder.yml', size: Buffer.byteLength(source), url: 'https://cdn.discordapp.com/attachments/builder.yml' },
    markdown: [],
  };
  vi.stubGlobal('fetch', async () => new Response(source));
  const readRoutes: string[] = [];
  const guild = {
    id: guildId,
    client: { rest: { get: async (route: string) => {
      readRoutes.push(route);
      if (route === Routes.guild(guildId)) return { id: guildId, features: [] };
      if (route === Routes.guildChannels(guildId)) return [{ id: channelId, name: 'Before', type: 0 }];
      if (route === Routes.guildRoles(guildId)) return [{ id: roleId, name: 'Before', managed: false }];
      throw Error(route);
    } } },
  } as unknown as Guild;
  try {
    const plan = await new Builder(directory).plan(guild, configAttachments, false);
    expect(plan.migrations).toBe(2);
    expect(plan.stages).toEqual([
      'Чтение настроек Discord', 'Миграция каналов и ролей', 'Роли и права доступа', 'Порядок ролей', 'Каналы, профиль и настройки сервера',
    ]);
    expect(readRoutes).toEqual([Routes.guild(guildId), Routes.guildRoles(guildId), Routes.guildChannels(guildId)]);
    expect(await readdir(directory)).toEqual([]);
  } finally {
    vi.unstubAllGlobals();
    await rm(directory, { recursive: true, force: true });
  }
});

test('community channel settings preserve forum tag IDs and round-trip through Discord fields', () => {
  const config = materializeConfig(parseConfig(`version: 1
channels:
  posts:
    type: forum
    name: Форум
    post-tags:
      - {name: Анонсы}
    require-post-tag: true
    post-layout: 2
    post-sort: 1
    post-reaction: '🚀'
    auto-archive: 1440
    thread-slowmode: 15
  stage:
    type: stage
    name: Трибуна
    user-limit: 500
    video-quality: 2
  news:
    type: announcement
    name: Объявления
    auto-archive: 60
`));
  const ledger = new Ledger({ version: 1, bindings: {}, posts: {}, replacements: {} }, async () => {});
  const forum = {
    id: channelId, name: 'Форум', type: 15, position: 0, flags: 4,
    available_tags: [{ id: roleId, name: 'Анонсы', moderated: true, emoji_id: null, emoji_name: '📣' }],
  };
  const posts = config.channels?.posts;
  if (!posts) throw new Error('Missing forum configuration');
  const { changes } = channelOptions(posts, forum, ledger, 96_000);
  expect(changes).toEqual({
    flags: 20, default_forum_layout: 2, default_sort_order: 1, default_auto_archive_duration: 1440,
    default_thread_rate_limit_per_user: 15, default_reaction_emoji: { emoji_id: null, emoji_name: '🚀' },
  });
  const updated = { ...forum, ...changes };
  const exported = exportChannelOptions(updated, 'forum', (_id, name) => name ?? undefined);
  expect(exported).toMatchObject({
    ...Object.fromEntries(Object.entries(posts).filter(([key]) => !['post-tags', 'type', 'name'].includes(key))),
    'post-tags': [{ id: roleId, name: 'Анонсы', moderated: true, emoji: '📣' }],
  });
  expect(channelOptions({ ...posts, ...exported }, updated, ledger, 96_000).changes).toEqual({});
  expect(() => materializeConfig(parseConfig('version: 1\nchannels:\n  text: {type: text, name: Chat, post-layout: 2}')))
    .toThrow('post-layout');
});

test('apply continues after an unavailable bitrate and reports Hub and Guide handoffs', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'builder-hub-'));
  const guildRow = { id: guildId, features: [GuildFeature.Community], premium_tier: 0 };
  const channels = [{ id: channelId, name: 'Voice', type: 2, position: 0, bitrate: 64_000 }];
  const writes: [string, unknown][] = [];
  const guild = { id: guildId, client: { rest: {
    get: async (route: string) => {
      if (route === Routes.guild(guildId)) return guildRow;
      if (route === Routes.guildRoles(guildId)) return [];
      if (route === Routes.guildChannels(guildId)) return channels;
      if (route === Routes.guildOnboarding(guildId)) return { enabled: false, mode: 1, default_channel_ids: [], prompts: [] };
      throw Error(route);
    },
    patch: async (route: string, { body }: { body: Record<string, unknown> }) => {
      writes.push([route, JSON.parse(JSON.stringify(body))]);
      return { ...channels[0], ...body };
    },
    put: async (route: string, { body }: { body: Record<string, unknown> }) => {
      writes.push([route, JSON.parse(JSON.stringify(body))]);
    },
  } } } as unknown as Guild;
  try {
    const builder = new Builder(directory);
    const config = builder.validate(`version: 1
channels:
  voice: {id: '${channelId}', name: Voice, type: voice, bitrate: 384000, user-limit: 25}
onboarding:
  enabled: true
  guide:
    welcome: Добро пожаловать
server-hub:
  enabled: true
  widgets:
    - {type: leaderboard, notifications: true}
    - {type: text-image, text: Привет}
`, new Map());
    const progress = new ApplyProgress();
    await builder.apply(guild, config, false, progress);
    expect(writes).toEqual([
      [Routes.channel(channelId), { name: 'Voice', parent_id: null, user_limit: 25 }],
      [Routes.guildOnboarding(guildId), { enabled: true }],
    ]);
    expect(progress.stages).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: 'Каналы, профиль и настройки сервера', status: 'skipped', detail: expect.stringContaining('битрейт') }),
      expect.objectContaining({ label: 'Адаптация', status: 'done' }),
      expect.objectContaining({ label: 'Путеводитель по серверу', status: 'manual' }),
      expect.objectContaining({ label: 'Центр сервера', status: 'manual' }),
    ]));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('configuration accepts 15 onboarding prompts and rejects a 16th across both groups', () => {
  const withPrompts = (count: number) => JSON.stringify({
    version: 1,
    onboarding: {
      prompts: Array.from({ length: count }, (_, index) => ({
        title: `Question ${index + 1}`, type: 0, 'single-select': true,
        required: false, 'in-onboarding': index % 2 === 0, options: [{ title: 'Answer' }],
      })),
    },
  });
  expect(parseConfig(withPrompts(15), 'json').onboarding?.prompts).toHaveLength(15);
  expect(() => parseConfig(withPrompts(16), 'json')).toThrow('onboarding.prompts — Допускается не более 15 вопросов');
});

test('role ordering uses Discord ties and groups only editable roles outside the config at the bottom', async () => {
  const [outside, group, newer, older, integration, top, protectedOutside] =
    [70, 60, 50, 40, 30, 20, 10].map((n) => String(123456789012345600n + BigInt(n)));
  const bot = '623456789012345678';
  let roles = [
    { id: guildId, position: 0 },
    { id: older, position: 1 },
    { id: group, position: 1 },
    { id: newer, position: 1 },
    { id: integration, position: 2, managed: true },
    { id: outside, position: 2 },
    { id: top, position: 3, name: 'buildy', managed: true },
    { id: protectedOutside, position: 4 },
  ] as APIRole[];
  const patch = vi.fn(async (_route: string, { body }: { body: { id: string; position: number }[] }) => {
    expect(body.every(({ id, position }) => ![guildId, integration, top, protectedOutside].includes(id)
      && position > 0 && position < 3)).toBe(true);
    roles = roles.map((role) => ({ ...role, position: body.find(({ id }) => id === role.id)?.position ?? role.position }));
    return roles;
  });
  const guild = { id: guildId, client: { user: { id: bot }, rest: {
    get: async (route: string) => {
      if (route === Routes.guildRoles(guildId)) return roles;
      if (route === Routes.guildMember(guildId, bot)) return { roles: [top] };
      throw Error(route);
    },
    patch,
  } } } as unknown as Guild;
  const ledger = new Ledger({
    version: 1, bindings: { roles: { newer, group } }, posts: {}, replacements: {},
  }, async () => {});
  const requested = new Map([['newer', 1], ['group', undefined]]);
  expect(await applyRoleOrder(guild, requested, ledger)).toBeUndefined();
  expect(orderedGuildRoles(roles, guildId).filter(({ id }) => [older, outside, group, newer].includes(id))
    .map(({ id }) => id)).toEqual([older, outside, group, newer]);
  expect(await applyRoleOrder(guild, requested, ledger)).toBeUndefined();
  expect(patch).toHaveBeenCalledTimes(1);
});
