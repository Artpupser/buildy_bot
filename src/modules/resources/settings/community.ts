import { GuildFeature, Routes } from 'discord.js';
import type { APIGuild, Guild } from 'discord.js';
import type { Operation } from '../../../core/contracts/operation.interface.js';
import type { Config } from '../../configuration/schemas/config.schema.js';
import { tryDiscordFeature } from '../../../infrastructure/discord/adapters/discord-permissions.js';
import type { Ledger } from '../../state/state.service.js';
import { channelId } from '../channels/channel.resource.js';
import { lookupId } from '../../state/resource-bindings.js';
import { applyAutoMod } from '../automod/automod.resource.js';
import { applyOnboarding, applyWelcome } from '../onboarding/onboarding.resource.js';
import { applyWidget } from '../widgets/widget.resource.js';
import { missingDiscordFeature } from '../../../infrastructure/discord/capabilities.js';
import { communityPermissionHint } from '../../../shared/constants/permission-hints.js';

export function communitySettingsSteps(guild: Guild, config: Config, ledger: Ledger, currentGuild: () => APIGuild) {
  const rest = guild.client.rest;
  const channel = (ref: string) => channelId(config, ledger, ref);
  const role = (ref: string) => lookupId(ledger, 'roles', ref);
  const steps: Pick<Operation, 'label' | 'run'>[] = [];
  const add = (label: string, run: Operation['run']) => {
    steps.push({ label, run: async () => {
      const attempt = await tryDiscordFeature(label, communityPermissionHint, run);
      return attempt.skipped ?? attempt.result;
    } });
  };
  const { widget, 'welcome-screen': welcome, onboarding, incidents, automod } = config;
  if (widget) add('Публичный виджет', () => applyWidget(guild, {
    enabled: widget.enabled, channel_id: widget.channel ? channel(widget.channel) : null,
  }));
  if (welcome) add('Экран приветствия', () => applyWelcome(guild, welcome, channel, ledger));
  if (onboarding && Object.entries(onboarding).some(([field]) => field !== 'guide')) {
    add('Адаптация', async () => {
      const unavailable = missingDiscordFeature(currentGuild().features, GuildFeature.Community);
      if (unavailable) return unavailable;
      await applyOnboarding(guild, onboarding, channel, role, ledger);
    });
  }
  if (onboarding?.guide && Object.keys(onboarding.guide).length) steps.push({
    label: 'Путеводитель по серверу',
    run: async () => ({ status: 'manual', detail: 'Перенесите черновик в «Настройки сервера → Адаптация → Путеводитель» в Discord.' }),
  });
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
