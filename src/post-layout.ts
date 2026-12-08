export const imagePlacements = ['below', 'above', 'thumbnail'] as const;
export type ImagePlacement = typeof imagePlacements[number];

export function splitPostMedia<T>(media: readonly T[], placement: ImagePlacement | undefined, isImage: (item: T) => boolean) {
  if (placement === 'above') return { above: media.filter(isImage), thumbnail: undefined, below: media.filter((item) => !isImage(item)) };
  const index = placement === 'thumbnail' ? media.findIndex(isImage) : -1;
  return { above: [], thumbnail: media[index], below: index < 0 ? media : media.filter((_, position) => position !== index) };
}
