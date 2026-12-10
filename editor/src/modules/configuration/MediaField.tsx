import { Button, FileButton, Group, Image, Stack, Text } from '@mantine/core';
import { IconDownload, IconPhoto, IconUpload } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { supportsWebp } from '../../../../src/shared/constants/media-profiles';
import type { ImageOutputFormat, MediaProfile } from '../../../../src/shared/constants/media-profiles';
import { optimizeMedia } from '../../infrastructure/api';
import { formatSize } from '../../shared/format-size';
import { imageData } from './emoji-media';
import type { Path } from './schema';

const profiles: Record<string, MediaProfile> = {
  roles: 'role-icon', 'virtual-roles': 'role-icon', emojis: 'emoji', soundboard: 'soundboard',
  stickers: 'sticker', 'static-media': 'library', 'server-hub': 'server-hub',
};

export function MediaField({ label, path, value, onChange, format }: {
  label: string; path: Path; value: string; onChange(value: string, filename?: string): void; format?: ImageOutputFormat;
}) {
  const profile = profiles[String(path[0])] ?? 'guild';
  const webp = !format && supportsWebp(profile);
  const image = imageData.test(value);
  const accept = format === 'gif' ? 'image/gif' : format === 'png' ? 'image/png,image/jpeg,image/webp'
    : format === 'webp' ? 'image/*' : profile === 'soundboard' ? 'audio/*' : profile === 'library' ? 'image/*,audio/*' : profile === 'sticker' ? 'image/*,application/json' : 'image/*';
  const [status, setStatus] = useState<{ text: string; error?: boolean }>();
  const [loading, setLoading] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const uploadInput = useRef<() => void>(null);
  const webpInput = useRef<() => void>(null);

  useEffect(() => () => pending.current?.abort(), []);

  async function upload(file: Blob | null, outputFormat = format) {
    if (!file) return;
    uploadInput.current?.();
    webpInput.current?.();
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setStatus(undefined);
    try {
      const result = await optimizeMedia(file, profile, outputFormat, controller.signal);
      if (controller.signal.aborted) return;
      onChange(result.data, file instanceof File ? file.name : undefined);
      setStatus({ text: `${formatSize(result.originalSize)} → ${formatSize(result.size)}` });
    } catch (issue) {
      if (!controller.signal.aborted) setStatus({ error: true, text: issue instanceof Error ? issue.message : 'Ошибка загрузки.' });
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  return <Stack gap="xs">
    <Text size="sm" fw={500}>{label}</Text>
    {image && <Image src={value} alt={label} fit="contain" maw={320} mah={175} />}
    <Group gap="xs">
      {profile === 'server-hub' && image && <Button component="a" href={value}
        download={`server-hub.${value.slice('data:image/'.length, value.indexOf(';'))}`}
        size="xs" variant="subtle" leftSection={<IconDownload size={15} />}>Скачать изображение</Button>}
      <FileButton resetRef={uploadInput} onChange={(file) => upload(file)} accept={accept}>{(props) =>
        <Button {...props} disabled={loading} size="xs" variant="default" leftSection={<IconUpload size={15} />}>
          {format === 'gif' ? 'Загрузить GIF' : format === 'webp' ? 'Загрузить как WebP' : 'Загрузить файл'}
        </Button>}</FileButton>
      {webp && <FileButton resetRef={webpInput} accept="image/*" onChange={(file) => upload(file, 'webp')}>{(props) =>
        <Button {...props} disabled={loading} size="xs" variant="light" leftSection={<IconPhoto size={15} />}>Загрузить как WebP</Button>}
      </FileButton>}
      {webp && image && !value.startsWith('data:image/webp;') && <Button disabled={loading} size="xs" variant="light" onClick={() => {
        try {
          const bytes = Uint8Array.from(atob(value.slice(value.indexOf(',') + 1)), (char) => char.charCodeAt(0));
          void upload(new Blob([bytes]), 'webp');
        } catch { setStatus({ error: true, text: 'Не удалось прочитать изображение из конфигурации.' }); }
      }}>Конвертировать в WebP</Button>}
    </Group>
    {(loading || status) && <Text role="status" size="xs" c={status?.error ? 'red.4' : 'dimmed'}>
      {loading ? 'Обрабатываем файл…' : status?.text}
    </Text>}
  </Stack>;
}
