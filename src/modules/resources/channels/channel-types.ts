export const channelTypes = { text: 0, voice: 2, category: 4, announcement: 5, stage: 13, forum: 15, media: 16 } as const;
export type ChannelKind = keyof typeof channelTypes;

export const webhookChannelTypes = ['text', 'announcement', 'forum', 'media'] as const;
export const staticChannelTypes = ['text', 'announcement'] as const;
export const voiceChannelTypes = ['voice', 'stage'] as const;
export const slowmodeChannelTypes = ['text', 'voice', 'stage', 'forum', 'media'] as const;
export const childChannelTypes = ['text', 'voice', 'announcement', 'stage', 'forum', 'media'] as const;
export const channelTopicLimits: Readonly<Partial<Record<ChannelKind, number>>> = {
  text: 1024, announcement: 1024, forum: 4096, media: 4096,
};
export const maxChannelTopicLength = Math.max(...Object.values(channelTopicLimits));

export const channelKinds = Object.keys(channelTypes) as ChannelKind[];

export function supportsChannelType(types: readonly ChannelKind[], type: ChannelKind) {
  return types.includes(type);
}

export const boostBitrateLimits = [96_000, 128_000, 256_000, 384_000] as const;
export const stageBitrateLimit = 64_000;
export const voiceUserLimit = 99;
export const stageUserLimit = 10_000;
export const forumChannelTypes = ['forum', 'media'] as const;
export const archiveDurations = [60, 1440, 4320, 10080] as const;
export const threadSlowmodeChannelTypes = ['text', 'forum', 'media'] as const;
export const channelTypeLabels = {
  text: 'Текстовый', voice: 'Голосовой', category: 'Категория', announcement: 'Объявление',
  stage: 'Трибуна', forum: 'Посты (форум)', media: 'Медиа',
} satisfies Record<ChannelKind, string>;
