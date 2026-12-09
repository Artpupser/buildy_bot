import { GuildFeature } from 'discord.js';
import type { Config, guildImageFields } from '../../modules/configuration/schemas/config.schema.js';

type GuildImageField = typeof guildImageFields[number];
export const guildImageLabels: Record<GuildImageField, string> = {
  icon: 'Значок сервера',
  splash: 'Фон приглашения',
  banner: 'Баннер сервера',
  discovery_splash: 'Фон «Путешествий»',
};

export function guildImageFeature(field: GuildImageField, value: string): GuildFeature | undefined {
  switch (field) {
    case 'icon': return value.startsWith('data:image/gif;') ? GuildFeature.AnimatedIcon : undefined;
    case 'splash': return GuildFeature.InviteSplash;
    case 'banner': return value.startsWith('data:image/gif;') ? GuildFeature.AnimatedBanner : GuildFeature.Banner;
    case 'discovery_splash': return GuildFeature.Discoverable;
  }
}

export function missingDiscordFeature(features: readonly string[], capability: GuildFeature | undefined) {
  if (capability && !features.includes(capability)) return `Discord не включил возможность ${capability} на сервере.`;
}

export function discoveryPreference(desired: Config['guild']) {
  return desired?.discoverable ?? desired?.features?.includes(GuildFeature.Discoverable);
}
