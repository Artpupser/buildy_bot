import { GuildFeature, RESTJSONErrorCodes, Routes } from 'discord.js';
import type { APIGuild, Guild } from 'discord.js';
import type { Config } from '../../configuration/schemas/config.schema.js';
import { hasDiscordErrorCode, withDiscordPermissions } from '../../../infrastructure/discord/adapters/discord-permissions.js';
import { auditReason } from '../../../shared/constants/audit.js';
import { discoveryPreference } from '../../../infrastructure/discord/capabilities.js';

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
