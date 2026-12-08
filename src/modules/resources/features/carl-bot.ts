import { Routes, RESTJSONErrorCodes } from 'discord.js';
import type { Guild } from 'discord.js';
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
  if (desired.autoroles) {
    const roles = desired.autoroles.map((key) => '<@&' + lookupId(ledger, 'roles', key) + '>');
    const remaining = roles.length > 8 ? ` и ещё ${roles.length - 8}` : '';
    hints.push(`Автороли: ${roles.slice(0, 8).join(', ') || 'пустой список'}${remaining}`);
  }
  if (desired.welcome) hints.push(`Приветствие: <#${channelId(config, ledger, desired.welcome.channel)}>`);
  const prepared = Object.values(desired.modules ?? {}).reduce((total, items) => total + items.length, 0);
  if (prepared) hints.push(`Параметров для переноса: ${prepared}`);
  return `${hints.filter(Boolean).join(' · ') || 'Carl-bot найден'}. Настройте в панели: ${dashboard}`;
}
