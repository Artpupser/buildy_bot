import { Group, Image, Paper, Stack } from '@mantine/core';
import { useMemo } from 'react';
import { splitPostMedia } from '../../../../src/modules/resources/webhooks/post-layout';
import { tenorGifUrl } from '../../../../src/shared/utils/media-sources';
import { record } from './schema';
import type { ConfigObject } from './schema';

import { renderDiscordMarkdown } from './discord-markdown';
import { imageData } from './emoji-media';

const audioData = /^data:audio\/(?:mpeg|ogg|wav|x-wav);base64,[A-Za-z0-9+/]+={0,2}$/;

export function DiscordPreview({ text, root, post }: { text: string; root?: ConfigObject; post?: ConfigObject }) {
  const html = useMemo(() => renderDiscordMarkdown(text, record(root?.emojis)), [root?.emojis, text]);
  const media = (Array.isArray(post?.media) ? post.media : []).flatMap((key) => {
    const item = record(record(root?.['static-media'])[String(key)]);
    const { data, tenor } = record(item.source);
    const alt = String(item.name ?? key);
    if (typeof data === 'string' && imageData.test(data)) return [{ src: data, alt, isImage: true }];
    if (typeof data === 'string' && audioData.test(data)) return [{ src: data, alt, isImage: false }];
    const url = typeof tenor === 'string' && tenorGifUrl(tenor);
    return url ? [{ src: url.href, alt, isImage: true }] : [];
  });
  for (const gif of Array.isArray(post?.gifs) ? post.gifs : []) {
    const url = tenorGifUrl(String(gif));
    if (url) media.push({ src: url.href, alt: 'GIF из Tenor', isImage: true });
  }
  const position = post?.['image-placement'];
  const { above, thumbnail, below } = splitPostMedia(media, position === 'above' || position === 'thumbnail' ? position : undefined,
    (item) => item.isImage);
  return <Paper p="sm" className="discord-message"><Stack gap="xs">
    {above.map(({ src, alt }) => <Image key={src} src={src} alt={alt} maw={420} />)}
    <Group justify="space-between" align="start" wrap="nowrap">
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: Markdown raw HTML is disabled and the custom renderer validates media sources and escapes labels. */}
      <div dangerouslySetInnerHTML={{ __html: html }} />
      {thumbnail && <Image src={thumbnail.src} alt={thumbnail.alt} w={80} h={80} fit="contain" />}
    </Group>
    {below.map(({ src, alt, isImage }) => isImage
      ? <Image key={src} src={src} alt={alt} maw={420} />
      : <div key={src}>
        {/* biome-ignore lint/a11y/useMediaCaption: Configuration assets provide a title and no caption track for browser playback. */}
        <audio aria-label={alt} controls src={src} />
      </div>)}
  </Stack></Paper>;
}
