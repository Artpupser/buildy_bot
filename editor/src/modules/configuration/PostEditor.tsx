import { Alert, Avatar, Button, FileButton, Group, NavLink, Paper, Select, Stack, Text, TextInput, Title } from '@mantine/core';
import { IconFileText, IconPlus, IconTrash, IconUpload } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { staticChannelTypes } from '../../../../src/modules/resources/channels/channel-types';
import type { Models, Schema } from '../../core/types';
import { DiscordPreview } from './DiscordPreview';
import { imageData } from './emoji-media';
import { record, resolve } from './schema';
import type { ConfigObject, Path } from './schema';
import { SchemaField } from './SchemaField';

export function PostPreview({ name, post, root }: { name: string; post: ConfigObject; root: ConfigObject }) {
  const content = record(post.content);
  const webhook = record(record(root.webhooks)[String(post.webhook)]);
  const avatar = typeof webhook.avatar === 'string' && imageData.test(webhook.avatar) ? webhook.avatar : undefined;
  return <Paper withBorder p="sm"><Stack gap="xs">
    <Group gap="xs"><Avatar src={avatar} size="sm" /><Text fw={600}>{String(webhook.name ?? name)}</Text></Group>
    {typeof content.markdown === 'string' && <Text size="sm" c="dimmed">Внешний Markdown-файл · {content.markdown}</Text>}
    <DiscordPreview root={root} post={post} text={typeof content.text === 'string' ? content.text : ''} />
  </Stack></Paper>;
}

export function PostEditor({ root, models, write, onError }: {
  root: ConfigObject; models: Models; write(path: Path, value: unknown): void; onError(message: string): void;
}) {
  const [channelKey, setChannel] = useState('');
  const [postKey, setPost] = useState('');
  const [newKey, setNewKey] = useState('');
  const channels = Object.entries(record(root.channels)).filter(([, value]) =>
    staticChannelTypes.some((type) => type === record(value).type));
  const channel = channels.find(([key]) => key === channelKey) ?? channels.find(([, value]) =>
    Object.keys(record(record(value).static)).length > 0) ?? channels[0];
  const posts = record(record(channel?.[1]).static);
  const selected = Object.hasOwn(posts, postKey) ? postKey : Object.keys(posts)[0];
  const post = record(posts[selected]);
  const channelSchema = models.Config?.properties?.channels?.additionalProperties;
  const entrySchema = channelSchema && resolve(models, channelSchema).properties?.static?.additionalProperties;
  const fields = entrySchema && resolve(models, entrySchema);
  const validKey = /^[a-zA-Z\d][a-zA-Z\d_-]{0,63}$/.test(newKey) && !Object.hasOwn(posts, newKey) &&
    !['constructor', 'prototype', '__proto__'].includes(newKey);

  if (!channel || !fields) return <Alert>Добавьте текстовый канал или канал объявлений, чтобы настроить публикации.</Alert>;
  const postPath = ['channels', channel[0], 'static', selected];

  function addPost() {
    if (!channel || !validKey) return;
    write(['channels', channel[0], 'static', newKey], { content: { text: '' } });
    setPost(newKey);
    setNewKey('');
  }

  return <div className="resource-workbench">
    <Stack gap="sm">
      <Select label="Канал публикации" searchable allowDeselect={false}
        data={channels.map(([value, spec]) => ({ value, label: String(record(spec).name ?? value) }))}
        value={channel[0]} onChange={(value) => { setChannel(value ?? ''); setPost(''); }} />
      <Paper p="xs" withBorder>
        {Object.keys(posts).map((key) => <NavLink key={key} component="button" label={key} active={key === selected}
          leftSection={<IconFileText size={16} />} onClick={() => setPost(key)} />)}
        <Stack p="xs" gap="xs">
          <TextInput label="Ключ нового поста" value={newKey} onChange={(e) => setNewKey(e.currentTarget.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') addPost(); }} />
          <Button size="xs" disabled={!validKey} leftSection={<IconPlus size={16} />} onClick={addPost}>Добавить пост</Button>
        </Stack>
      </Paper>
    </Stack>
    {selected ? <Stack gap="sm" key={JSON.stringify(postPath)}>
      <Group justify="space-between">
        <Title order={2} size="h3">{selected}</Title>
        <Button size="xs" color="red" variant="subtle" leftSection={<IconTrash size={16} />}
          onClick={() => write(postPath, undefined)}>Убрать пост из конфига</Button>
      </Group>
      <PostFields fields={fields} post={post} name={selected} root={root} models={models} path={postPath}
        write={write} onError={onError} />
    </Stack> : <Alert>В этом канале пока нет статических постов.</Alert>}
  </div>;
}

function PostFields({ fields, post, name, root, models, path, write, onError }: {
  fields: Schema; post: ConfigObject; name: string; root: ConfigObject; models: Models; path: Path;
  write(path: Path, value: unknown): void; onError(message: string): void;
}) {
  const content = fields.properties?.content;
  const reset = useRef<() => void>(null);
  const pending = useRef(0);

  useEffect(() => () => { pending.current++; }, []);

  async function importMarkdown(file: File | null) {
    if (!file) return;
    reset.current?.();
    const current = ++pending.current;
    const maxLength = 200_000;
    if (file.size > maxLength * 4) { onError('Markdown-файл превышает лимит в 200 000 символов.'); return; }
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      if (current !== pending.current) return;
      if (text.length > maxLength) { onError('Markdown-файл превышает лимит в 200 000 символов.'); return; }
      write([...path, 'content'], { text });
    } catch { if (current === pending.current) onError('Не удалось прочитать Markdown-файл в кодировке UTF-8.'); }
  }

  return <Stack gap="sm">
    {content && <SchemaField schema={content} models={models} root={root} path={[...path, 'content']} value={post.content}
      write={write} required />}
    <Group>
      <FileButton resetRef={reset} accept=".md,text/markdown" onChange={importMarkdown}>{(props) =>
        <Button {...props} variant="light" size="xs" leftSection={<IconUpload size={15} />}>Вставить текст из .md</Button>}
      </FileButton>
    </Group>
    <PostPreview name={name} post={post} root={root} />
    {Object.entries(fields.properties ?? {}).filter(([key]) => key !== 'content').map(([key, schema]) =>
      <SchemaField key={key} schema={schema} models={models} root={root} path={[...path, key]} value={post[key]} write={write}
        required={fields.required?.includes(key)} />)}
  </Stack>;
}
