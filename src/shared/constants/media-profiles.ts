export const mediaProfiles = ['library', 'guild', 'role-icon', 'emoji', 'sticker', 'soundboard'] as const;
export type MediaProfile = typeof mediaProfiles[number];

export const imageOutputFormats = ['webp', 'png', 'gif'] as const;
export type ImageOutputFormat = typeof imageOutputFormats[number];

export function supportsWebp(profile: MediaProfile) {
  return profile === 'library' || profile === 'emoji';
}
