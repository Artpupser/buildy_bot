import { isDeepStrictEqual } from 'node:util';
import { Routes, SnowflakeUtil } from 'discord.js';
import type { APIGuildOnboarding, APIGuildWelcomeScreen, Guild } from 'discord.js';
import type { Config } from '../../configuration/schemas/config.schema.js';
import { emojiFields } from '../emojis/emoji.resource.js';
import type { Ledger } from '../../state/state.service.js';
import { auditReason } from '../../../shared/constants/audit.js';

export function fetchWelcome(guild: Guild) {
  return guild.client.rest.get(Routes.guildWelcomeScreen(guild.id)) as Promise<APIGuildWelcomeScreen>;
}
export function fetchOnboarding(guild: Guild) {
  return guild.client.rest.get(Routes.guildOnboarding(guild.id)) as Promise<APIGuildOnboarding>;
}

export async function applyOnboarding(guild: Guild, desired: NonNullable<Config['onboarding']>,
  channel: (ref: string) => string, role: (ref: string) => string, ledger: Ledger) {
  if (desired.enabled === undefined && desired.mode === undefined &&
      desired.prompts === undefined && desired['default-channels'] === undefined) return;
  const current = await fetchOnboarding(guild);
  const usedPrompts = new Set<string>();
  const prompts = desired.prompts?.map((prompt) => {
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
  const defaults = desired['default-channels']?.map(channel);
  const body = {
    prompts,
    enabled: desired.enabled === current.enabled ? undefined : desired.enabled,
    mode: desired.mode === current.mode ? undefined : desired.mode,
    default_channel_ids: isDeepStrictEqual(defaults, current.default_channel_ids) ? undefined : defaults,
  };
  if (Object.values(body).every((value) => value === undefined)) return;
  await guild.client.rest.put(Routes.guildOnboarding(guild.id), {
    body,
    reason: auditReason,
  });
}

export async function applyWelcome(guild: Guild, desired: NonNullable<Config['welcome-screen']>,
  channel: (ref: string) => string, ledger: Ledger) {
  const welcome_channels = desired.channels.map((entry) => ({
    channel_id: channel(entry.channel), description: entry.description, ...emojiFields(entry.emoji ?? null, ledger),
  }));
  await guild.client.rest.patch(Routes.guildWelcomeScreen(guild.id), {
    body: { enabled: desired.enabled, description: desired.description, welcome_channels }, reason: auditReason,
  });
}
