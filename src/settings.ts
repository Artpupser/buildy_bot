import { isDeepStrictEqual } from 'node:util';
import { GuildFeature, RESTJSONErrorCodes, Routes, SnowflakeUtil } from 'discord.js';
import type { APIGuild, APIGuildOnboarding, APIGuildWelcomeScreen, APIGuildWidgetSettings, APIAutoModerationRule, Guild } from 'discord.js';
import { guildChannelFields, mutableFeatures } from './config.js';
import type { Config } from './config.js';
import { hasDiscordErrorCode, withDiscordPermissions } from './discord-permissions.js';
import { emojiFields } from './expressions.js';
import type { Ledger } from './state.js';
import { auditReason, channelId, lookupId } from './structure.js';

const communitySetupFields = ['verification_level', 'default_message_notifications', 'explicit_content_filter',
  'rules_channel_id', 'public_updates_channel_id'] as const;
const guildPermissionHint = 'Проверьте право бота «Управлять сервером».';
const communityPermissionHint = 'Проверьте право бота «Управлять сервером» и доступ к указанным каналам.';

function checkGuildImages(desired: NonNullable<Config['guild']>, features: readonly string[]) {
  const requirements = [
    [desired.icon?.startsWith('data:image/gif;'), 'ANIMATED_ICON', 'Анимированный значок сервера'],
    [desired.splash, 'INVITE_SPLASH', 'Фон приглашения'],
    [desired.banner, desired.banner?.startsWith('data:image/gif;') ? 'ANIMATED_BANNER' : 'BANNER', 'Баннер сервера'],
  ] as const;
  for (const [value, feature, label] of requirements) {
    if (value && !features.includes(feature)) throw new Error(`«${label}» недоступен на этом сервере. Discord не включил возможность ${feature}.`);
  }
}

export function fetchGuild(guild: Guild): Promise<APIGuild> {
  return guild.client.rest.get(Routes.guild(guild.id)) as Promise<APIGuild>;
}

function discoveryPreference(desired: Config['guild']) {
  return desired?.discoverable ?? desired?.features?.includes(GuildFeature.Discoverable);
}

export async function applyGuildSettings(guild: Guild, config: Config, ledger: Ledger, current: APIGuild): Promise<APIGuild> {
  if (!config.guild) return current;
  const { features: desiredFeatures, discoverable, ...desired } = config.guild;
  checkGuildImages(desired, current.features);
  for (const field of guildChannelFields) {
    const ref = desired[field];
    if (typeof ref === 'string') desired[field] = channelId(config, ledger, ref);
  }
  const body: Record<string, unknown> = {};
  for (const [field, value] of Object.entries(desired)) {
    if (value !== current[field as keyof APIGuild]) body[field] = value;
  }
  const features = new Set<string>(current.features);
  if (desiredFeatures !== undefined) {
    for (const feature of mutableFeatures) {
      if (feature !== GuildFeature.Discoverable) features.delete(feature);
    }
    for (const feature of desiredFeatures) {
      if (feature !== GuildFeature.Discoverable) features.add(feature);
    }
  }
  if (discoveryPreference({ features: desiredFeatures, discoverable }) === false ||
      (desiredFeatures !== undefined && !features.has(GuildFeature.Community))) {
    features.delete(GuildFeature.Discoverable);
  }
  if (!isDeepStrictEqual([...features].sort(), [...current.features].sort())) body.features = [...features];
  const enablingCommunity = features.has(GuildFeature.Community) && !current.features.includes(GuildFeature.Community);
  if (enablingCommunity) {
    for (const field of communitySetupFields) {
      body[field] = desired[field] === undefined ? current[field] : desired[field];
    }
  }
  if (!Object.keys(body).length) return current;
  return withDiscordPermissions(enablingCommunity ? 'включение сообщества' : 'настройка сервера', guildPermissionHint,
    () => guild.client.rest.patch(Routes.guild(guild.id), { body, reason: auditReason }) as Promise<APIGuild>);
}

export async function enableDiscovery(guild: Guild, desired: Config['guild'], current: APIGuild): Promise<string | undefined> {
  if (discoveryPreference(desired) !== true || current.features.includes(GuildFeature.Discoverable)) return;
  if (!current.features.includes(GuildFeature.Community)) {
    return '«Путешествия» пропущены: для каталога Discord нужно включить «Сообщество».';
  }
  return withDiscordPermissions('включение «Путешествий»', 'Проверьте право бота «Администратор».', async () => {
    try {
      await guild.client.rest.patch(Routes.guild(guild.id), {
        body: { features: [...current.features, GuildFeature.Discoverable] }, reason: auditReason,
      });
    } catch (error) {
      if (!hasDiscordErrorCode(error, RESTJSONErrorCodes.FeatureTemporarilyDisabledServerSide)) throw error;
      return '«Путешествия» пропущены: Discord отклонил включение каталога (40006). Проверьте критерии в настройках сервера → «Доступ» → «Путешествия».';
    }
  });
}

export function fetchWelcome(guild: Guild) {
  return guild.client.rest.get(Routes.guildWelcomeScreen(guild.id)) as Promise<APIGuildWelcomeScreen>;
}
export function fetchOnboarding(guild: Guild) {
  return guild.client.rest.get(Routes.guildOnboarding(guild.id)) as Promise<APIGuildOnboarding>;
}
export function fetchWidget(guild: Guild) {
  return guild.client.rest.get(Routes.guildWidgetSettings(guild.id)) as Promise<APIGuildWidgetSettings>;
}
export function fetchAutoMod(guild: Guild) {
  return guild.client.rest.get(Routes.guildAutoModerationRules(guild.id)) as Promise<APIAutoModerationRule[]>;
}

export function communitySettingsSteps(guild: Guild, config: Config, ledger: Ledger) {
  const rest = guild.client.rest;
  const channel = (ref: string) => channelId(config, ledger, ref);
  const role = (ref: string) => lookupId(ledger, 'roles', ref);
  const steps: { label: string; run: () => Promise<string | void> }[] = [];
  const add = (label: string, run: () => Promise<string | void>) => {
    steps.push({ label, run: () => withDiscordPermissions(label, communityPermissionHint, run) });
  };
  const { widget, 'welcome-screen': welcome, onboarding, incidents, automod } = config;
  if (widget) add('Виджет', async () => {
    const desired = { enabled: widget.enabled, channel_id: widget.channel ? channel(widget.channel) : null };
    if (!isDeepStrictEqual(desired, await fetchWidget(guild))) {
      await rest.patch(Routes.guildWidgetSettings(guild.id), { body: desired, reason: auditReason });
    }
  });
  if (welcome) add('Экран приветствия', async () => {
    const welcome_channels = welcome.channels.map((entry) => ({
      channel_id: channel(entry.channel), description: entry.description, ...emojiFields(entry.emoji ?? null, ledger),
    }));
    await rest.patch(Routes.guildWelcomeScreen(guild.id), {
      body: { enabled: welcome.enabled, description: welcome.description, welcome_channels }, reason: auditReason,
    });
  });
  if (onboarding) add('Адаптация', () => applyOnboarding(guild, onboarding, channel, role, ledger));
  if (incidents && Object.keys(incidents).length) add('Пауза ЛС и приглашений', async () => {
    const now = Date.now();
    const entries = Object.entries(incidents);
    const active = entries.filter(([, value]) => value === null || (value !== undefined && Date.parse(value) > now));
    if (active.length) await rest.put(Routes.guildIncidentActions(guild.id), { body: Object.fromEntries(active) });
    const expired = entries.filter(([key]) => !active.some(([activeKey]) => activeKey === key)).map(([key]) =>
      key === 'dms_disabled_until' ? 'личных сообщений' : 'приглашений');
    if (expired.length) {
      const remaining = active.length ? ' Действующие настройки применены.' : '';
      return `Истёк срок паузы ${expired.join(' и ')}.${remaining}`;
    }
  });
  if (automod && Object.keys(automod).length) add('AutoMod', () => applyAutoMod(guild, automod, ledger, channel, role));
  return steps;
}

function isDefaultAutoModRule(rule: APIAutoModerationRule) {
  const discordAutoModUserId = '1008776202191634432';
  return rule.creator_id === discordAutoModUserId
    && SnowflakeUtil.timestampFrom(rule.id) < SnowflakeUtil.timestampFrom(rule.guild_id);
}

function comparableActions(actions: readonly { type: number; metadata?: object }[]) {
  return actions.map(({ type, metadata }) => ({
    type, metadata: Object.fromEntries(Object.entries(metadata ?? {}).filter(([, value]) => value != null)),
  }));
}

function sameIds(wanted: string[] | undefined, current: string[]) {
  return wanted === undefined || isDeepStrictEqual([...wanted].sort(), [...current].sort());
}

async function applyAutoMod(guild: Guild, rules: NonNullable<Config['automod']>, ledger: Ledger,
  channel: (ref: string) => string, role: (ref: string) => string) {
  const rest = guild.client.rest;
  const live = await fetchAutoMod(guild);
  const current = live.filter((rule) => !isDefaultAutoModRule(rule));
  const defaults = live.filter(isDefaultAutoModRule);
  for (const [key, spec] of Object.entries(rules)) {
    const saved = ledger.find('automod', key, current, (entry) => entry.id, (entry) => entry.name === spec.name);
    const baseline = saved ? undefined : ledger.find('automod', key, defaults, (entry) => entry.id,
      (entry) => entry.name === spec.name && entry.trigger_type === spec.trigger_type);
    const existing = saved ?? baseline;
    if (existing && existing.trigger_type !== spec.trigger_type) {
      throw new Error(`У правила «${key}» нельзя изменить тип триггера. Используйте другой ключ и имя.`);
    }
    const actions = spec.actions.map((action) => {
      switch (action.type) {
        case 1: return { type: action.type, metadata: { custom_message: action.custom_message } };
        case 2: return { type: action.type, metadata: { channel_id: channel(action.channel) } };
        case 3: return { type: action.type, metadata: { duration_seconds: action.duration_seconds } };
        case 4: return { type: action.type };
      }
    });
    const body = {
      name: spec.name, event_type: spec.trigger_type === 6 ? 2 : 1, trigger_metadata: spec.trigger_metadata,
      enabled: spec.enabled, actions, exempt_channels: spec['exempt-channels']?.map(channel), exempt_roles: spec['exempt-roles']?.map(role),
    };
    if (existing && existing.name === body.name && existing.event_type === body.event_type
      && (body.enabled === undefined || existing.enabled === body.enabled)
      && Object.entries(body.trigger_metadata ?? {}).every(([field, value]) => {
        const current = existing.trigger_metadata[field as keyof typeof existing.trigger_metadata];
        return isDeepStrictEqual(Array.isArray(value) ? [...value].sort() : value, Array.isArray(current) ? [...current].sort() : current);
      })
      && isDeepStrictEqual(comparableActions(existing.actions), comparableActions(body.actions))
      && sameIds(body.exempt_channels, existing.exempt_channels) && sameIds(body.exempt_roles, existing.exempt_roles)) {
      await ledger.bind('automod', key, existing.id);
      continue;
    }
    const operation = saved ? 'изменение' : 'создание';
    const rule = await withDiscordPermissions(`${operation} правила AutoMod «${key}»`, communityPermissionHint,
      () => (saved
        ? rest.patch(Routes.guildAutoModerationRule(guild.id, saved.id), { body, reason: auditReason })
        : rest.post(Routes.guildAutoModerationRules(guild.id), {
          reason: auditReason,
          body: {
            ...body, trigger_type: spec.trigger_type,
            trigger_metadata: baseline ? { ...baseline.trigger_metadata, ...body.trigger_metadata } : body.trigger_metadata,
            enabled: body.enabled ?? baseline?.enabled,
            exempt_channels: body.exempt_channels ?? baseline?.exempt_channels,
            exempt_roles: body.exempt_roles ?? baseline?.exempt_roles,
          },
        })) as Promise<APIAutoModerationRule>);
    if (!saved) current.push(rule);
    await ledger.bind('automod', key, rule.id);
  }
}

async function applyOnboarding(guild: Guild, desired: NonNullable<Config['onboarding']>,
  channel: (ref: string) => string, role: (ref: string) => string, ledger: Ledger) {
  const current = await fetchOnboarding(guild);
  const usedPrompts = new Set<string>();
  const prompts = desired.prompts.map((prompt) => {
    const existing = current.prompts.find((entry) => entry.title === prompt.title && !usedPrompts.has(entry.id));
    if (existing) usedPrompts.add(existing.id);
    const usedOptions = new Set<string>();
    return {
      id: existing?.id ?? SnowflakeUtil.generate().toString(),
      title: prompt.title, type: prompt.type, single_select: prompt['single-select'], required: prompt.required,
      in_onboarding: prompt['in-onboarding'],
      options: prompt.options.map((option) => {
        const previous = existing?.options.find((entry) => entry.title === option.title && !usedOptions.has(entry.id));
        if (previous) usedOptions.add(previous.id);
        return {
          id: previous?.id, title: option.title, description: option.description ?? null,
          channel_ids: (option.channels ?? []).map(channel),
          role_ids: (option.roles ?? []).map(role), ...emojiFields(option.emoji ?? null, ledger),
        };
      }),
    };
  });
  await guild.client.rest.put(Routes.guildOnboarding(guild.id), {
    body: { prompts, enabled: desired.enabled, mode: desired.mode, default_channel_ids: desired['default-channels'].map(channel) },
    reason: auditReason,
  });
}
