import { isDeepStrictEqual } from 'node:util';
import { Routes, SnowflakeUtil } from 'discord.js';
import type { APIAutoModerationRule, Guild } from 'discord.js';
import type { Config } from '../../configuration/schemas/config.schema.js';
import { tryDiscordFeature } from '../../../infrastructure/discord/adapters/discord-permissions.js';
import type { Ledger } from '../../state/state.service.js';
import { auditReason } from '../../../shared/constants/audit.js';
import { communityPermissionHint } from '../../../shared/constants/permission-hints.js';

export function fetchAutoMod(guild: Guild) {
  return guild.client.rest.get(Routes.guildAutoModerationRules(guild.id)) as Promise<APIAutoModerationRule[]>;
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

export async function applyAutoMod(guild: Guild, rules: NonNullable<Config['automod']>, ledger: Ledger,
  channel: (ref: string) => string, role: (ref: string) => string) {
  const rest = guild.client.rest;
  const live = await fetchAutoMod(guild);
  const current = live.filter((rule) => !isDefaultAutoModRule(rule));
  const defaults = live.filter(isDefaultAutoModRule);
  const skipped: string[] = [];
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
        default: return { type: action.type };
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
    const attempt = await tryDiscordFeature(`${operation} правила AutoMod «${key}»`, communityPermissionHint,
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
    if (attempt.skipped !== undefined) {
      skipped.push(`«${key}»: ${attempt.skipped}`);
      continue;
    }
    const rule = attempt.result;
    if (!saved) current.push(rule);
    await ledger.bind('automod', key, rule.id);
  }
  return skipped.length ? skipped.join(' ') : undefined;
}
