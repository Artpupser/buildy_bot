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

export const boostBitrateLimits = { 2: 256_000, 3: 384_000 } as const;
