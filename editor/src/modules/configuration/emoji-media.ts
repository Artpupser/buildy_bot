import { record } from './schema';

export const imageData = /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const emojiId = /^\d{17,20}$/;

export function emojiImageSource(spec: unknown, id?: string, animated = true) {
  const { image, 'preview-id': previewId } = record(spec);
  if (typeof image === 'string' && imageData.test(image)) return image;
  const sourceId = id ?? previewId;
  if (typeof sourceId === 'string' && emojiId.test(sourceId)) {
    return `https://cdn.discordapp.com/emojis/${sourceId}.webp?size=48${animated ? '&animated=true' : ''}`;
  }
}
