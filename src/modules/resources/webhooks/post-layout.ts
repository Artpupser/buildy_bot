export const imagePlacements = ['below', 'above', 'thumbnail'] as const;
export type ImagePlacement = typeof imagePlacements[number];

export function splitPostMedia<T>(media: readonly T[], placement: ImagePlacement | undefined, isImage: (item: T) => boolean) {
  if (placement === 'below') return { above: [], below: media };
  return { above: media.filter(isImage), below: media.filter((item) => !isImage(item)) };
}
