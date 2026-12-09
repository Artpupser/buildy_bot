import { Routes, RESTJSONErrorCodes } from 'discord.js';
import type { Guild } from 'discord.js';
import type { ManualStage } from '../../../core/types/apply-progress.js';
import type { Config } from '../../configuration/schemas/config.schema.js';
import { hasDiscordErrorCode } from '../../../infrastructure/discord/adapters/discord-permissions.js';
import type { Ledger } from '../../state/state.service.js';
import { channelId } from '../channels/channel.resource.js';
import { lookupId } from '../../state/resource-bindings.js';

export async function inspectCarlBot(guild: Guild, config: Config, ledger: Ledger) {
  const desired = config['carl-bot'];
  if (!desired) return;
  try {
    await guild.client.rest.get(Routes.guildMember(guild.id, '235148962103951360'));
  } catch (error) {
    if (!hasDiscordErrorCode(error, RESTJSONErrorCodes.UnknownMember)) throw error;
    return 'Carl-bot не установлен на сервере.';
  }
  const dashboard = `https://carl.gg/dashboard/${guild.id}`;
  const hints: string[] = [];
  if (desired.moderation?.role) hints.push(`Модераторы: <@&${lookupId(ledger, 'roles', desired.moderation.role)}>`);
  if (desired.moderation?.['log-channel']) hints.push(`Журнал модерации: <#${channelId(config, ledger, desired.moderation['log-channel'])}>`);
  if (desired.autoroles?.length) {
    const roles = desired.autoroles.slice(0, 8).map((key) => `<@&${lookupId(ledger, 'roles', key)}>`);
    const remaining = desired.autoroles.length > roles.length ? ` и ещё ${desired.autoroles.length - roles.length}` : '';
    hints.push(`Автороли через \`/autorole add\`: ${roles.join(', ')}${remaining}`);
  } else if (desired.autoroles) hints.push('Автороли: пустой список в панели');
  if (desired.welcome) {
    const channel = channelId(config, ledger, desired.welcome.channel);
    hints.push(`Канал приветствий через \`/greetings welcome_channel\`: <#${channel}>`);
    hints.push(desired.welcome.embed ? 'Текст и Embed приветствия — в панели' : 'Текст из конфига — в параметр `/greetings welcome`');
  }
  const prepared = Object.values(desired.modules ?? {}).reduce((total, items) => total + items.length, 0);
  if (prepared) hints.push(`Подготовлено черновиков: ${prepared}`);
  const detail = `${hints.join(' · ') || 'Carl-bot найден'}. Панель: ${dashboard}`;
  return { status: 'manual', detail } satisfies ManualStage;
}
