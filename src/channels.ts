export const channelTypes = { text: 0, voice: 2, category: 4, announcement: 5, stage: 13, forum: 15, media: 16 } as const;
export type ChannelKind = keyof typeof channelTypes;

export const webhookChannelTypes = ['text', 'announcement', 'forum', 'media'] as const;
export const staticChannelTypes = ['text', 'announcement'] as const;
export const voiceChannelTypes = ['voice', 'stage'] as const;
export const slowmodeChannelTypes = ['text', 'voice', 'stage', 'forum', 'media'] as const;
export const childChannelTypes = ['text', 'voice', 'announcement', 'stage', 'forum', 'media'] as const;

export const channelKinds = Object.keys(channelTypes) as ChannelKind[];

export function supportsChannelType(types: readonly ChannelKind[], type: ChannelKind) {
  return types.includes(type);
}
