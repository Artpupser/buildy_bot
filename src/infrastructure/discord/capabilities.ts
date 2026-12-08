import { GuildFeature } from 'discord.js';
import type { Config } from '../../modules/configuration/schemas/config.schema.js';

export function checkGuildImages(desired: NonNullable<Config['guild']>, features: readonly string[]) {
  const requirements = [
    [desired.icon?.startsWith('data:image/gif;'), 'ANIMATED_ICON', 'Анимированный значок сервера'],
    [desired.splash, 'INVITE_SPLASH', 'Фон приглашения'],
    [desired.banner, desired.banner?.startsWith('data:image/gif;') ? 'ANIMATED_BANNER' : 'BANNER', 'Баннер сервера'],
  ] as const;
  for (const [value, feature, label] of requirements) {
    if (value && !features.includes(feature)) throw new Error(`«${label}» недоступен на этом сервере. Discord не включил возможность ${feature}.`);
  }
}

export function discoveryPreference(desired: Config['guild']) {
  return desired?.discoverable ?? desired?.features?.includes(GuildFeature.Discoverable);
}
