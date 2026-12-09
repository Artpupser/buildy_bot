import { Alert, Avatar, Button, Group, Paper, Select, SimpleGrid, Stack, Text, TextInput, Title } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { isMap, parseDocument } from 'yaml';
import type { Models, Schema } from '../../core/types';
import { labels } from './sections';
import { record, resolve, startValue } from './schema';
import type { Path } from './schema';
import { SchemaField } from './SchemaField';
import { ResourceTree } from './ResourceTree';
import { DiscordPreview } from './DiscordPreview';

type Props = {
  yaml: string;
  section: string;
  models: Models;
  onChange(yaml: string): void;
  onError(message: string): void;
};

const featureFields: Record<string, string[]> = {
  'boost-1': ['icon', 'splash', 'premium_progress_bar_enabled'],
  'boost-2': ['banner'],
  'boost-3': ['banner'],
  discovery: ['discoverable', 'description', 'preferred_locale'],
};

export function ResourceEditor({ yaml, section, models, onChange, onError }: Props) {
  const [selected, setSelected] = useState('');
  const [newKey, setNewKey] = useState('');
  const [query, setQuery] = useState('');
  const [tenorUrl, setTenorUrl] = useState('');
  const [gifs, setGifs] = useState<{ page: string; gif: string; title: string }[]>([]);
  const doc = useMemo(() => parseDocument(yaml), [yaml]);
  const root = useMemo(() => {
    if (doc.errors.length || !isMap(doc.contents)) return;
    try { return record(doc.toJS({ maxAliasCount: 0 })); } catch { return undefined; }
  }, [doc]);

  if (!root) return <Alert color="red">Исправьте YAML перед переходом к форме.</Alert>;
  const properties = models.Config?.properties ?? {};
  const channels = Object.entries(record(root.channels));
  const roles = Object.entries(record(root.roles));

  function write(path: Path, value: unknown) {
    try {
      if (value === undefined) doc.deleteIn(path);
      else doc.setIn(path, value);
      onChange(doc.toString({ lineWidth: 0 }));
    } catch (issue) { onError(issue instanceof Error ? issue.message : 'Не удалось сохранить поле.'); }
  }

  function field(model: Schema | undefined, path: Path, value: unknown, label?: string) {
    return model && root && <SchemaField key={JSON.stringify(path)} schema={model} path={path} root={root}
      models={models} value={value} write={write} label={label} />;
  }

  async function searchTenor(address?: string) {
    try {
      const response = await fetch(address ? `/api/tenor/resolve?url=${encodeURIComponent(address)}` :
        `/api/tenor/search?q=${encodeURIComponent(query.trim())}`);
      const result = await response.json() as { message?: string; items?: typeof gifs; item?: typeof gifs[number] };
      if (!response.ok) throw new Error(result.message ?? 'Ошибка Tenor.');
      setGifs(result.item ? [result.item] : result.items ?? []);
    } catch (error) { onError(error instanceof Error ? error.message : 'Ошибка Tenor.'); }
  }

  const orderedChannels = channels.toSorted(([, a], [, b]) => Number(record(a).position ?? 0) - Number(record(b).position ?? 0));
  if (section === 'server-preview') {
    const guild = record(root.guild);
    const key = channels.some(([key]) => key === selected) ? selected :
      channels.find(([, value]) => Object.keys(record(record(value).static)).length)?.[0] ?? channels[0]?.[0];
    const channel = record(record(root.channels)[key ?? '']);
    const posts = Object.entries(record(channel.static));
    const library = record(root['system-channels'])['static-media'];
    return <Stack>
      <Title order={2}>{String(guild.name ?? 'Сервер Discord')}</Title>
      {typeof guild.description === 'string' && <Text size="sm">{guild.description}</Text>}
      <div className="resource-workbench">
        <Stack>
          <ResourceTree rows={channels} selected={key} select={setSelected} />
          <Title order={3} size="h4">Роли</Title>
          <ResourceTree rows={roles} roles />
        </Stack>
        <Paper withBorder p="md"><Stack>
          <Title order={3}>{String(channel.name ?? 'Каналы')}</Title>
          {typeof channel.topic === 'string' && channel.topic && <DiscordPreview root={root} text={channel.topic} />}
          {posts.map(([name, value]) => {
            const post = record(value);
            const content = record(post.content);
            const webhook = record(record(root.webhooks)[String(post.webhook)]);
            return <Paper key={name} withBorder p="xs"><Stack gap="xs">
              <Group gap="xs">
                <Avatar src={typeof webhook.avatar === 'string' && /^data:image\/(png|jpeg|gif|webp);base64,/.test(webhook.avatar) ? webhook.avatar : undefined} size="sm" />
                <Text fw={600}>{String(webhook.name ?? name)}</Text>
              </Group>
              {typeof content.markdown === 'string' && <Text size="xs">Markdown-вложение · {content.markdown}</Text>}
              <DiscordPreview root={root} post={post} text={String(content.text ?? '')} />
            </Stack></Paper>;
          })}
          {!posts.length && <Text size="sm" c="dimmed">{key ? 'У канала нет публикаций.' : 'Добавьте канал, чтобы увидеть его содержимое.'}</Text>}
          {key && typeof library === 'string' && (key === library || `@${channel.tag}` === library) &&
            <DiscordPreview root={root} post={{ media: Object.keys(record(root['static-media'])) }} text="Медиатека" />}
        </Stack></Paper>
      </div>
    </Stack>;
  }

  if (section === 'content-tenor') {
    const posts = channels.flatMap(([channelKey, value]) => Object.entries(record(record(value).static))
      .map(([postKey, post]) => ({ channelKey, postKey, post: record(post), label: `${String(record(value).name ?? channelKey)} · ${postKey}` })));
    const post = posts.find(({ channelKey, postKey }) => selected === JSON.stringify([channelKey, postKey])) ?? posts[0];
    return <Stack>
      {posts.length > 0 && <Select label="Пост для вставки GIF" searchable data={posts.map(({ channelKey, postKey, label }) => ({
        value: JSON.stringify([channelKey, postKey]), label,
      }))} value={post ? JSON.stringify([post.channelKey, post.postKey]) : null} onChange={(value) => setSelected(value ?? '')} />}
      <Group align="end"><TextInput label="Поиск GIF в Tenor" value={query} onChange={(e) => setQuery(e.currentTarget.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && query.trim()) void searchTenor(); }} />
      <Button disabled={!query.trim()} onClick={() => void searchTenor()}>Найти</Button></Group>
      <Group align="end"><TextInput label="Ссылка на GIF Tenor" value={tenorUrl} onChange={(e) => setTenorUrl(e.currentTarget.value)} />
        <Button variant="light" disabled={!tenorUrl.trim()} onClick={() => void searchTenor(tenorUrl.trim())}>Открыть ссылку</Button>
      </Group>
      <SimpleGrid cols={{ base: 2, sm: 3, md: 4 }}>
        {gifs.map(({ gif, title }) => <Paper key={gif} withBorder p="xs">
          <img src={gif} alt={title} loading="lazy" style={{ maxWidth: '100%' }} />
          <Button size="xs" variant="subtle" onClick={() => { void navigator.clipboard.writeText(gif).catch(() => onError('Не удалось скопировать ссылку.')); }}>Скопировать ссылку</Button>
          {post && <Button size="xs" variant="subtle" onClick={() => {
            const current = Array.isArray(post.post.gifs) ? post.post.gifs : [];
            const next = [...new Set([...current, gif])];
            if (next.length + (Array.isArray(post.post.media) ? post.post.media.length : 0) > 10) {
              onError('В одном посте можно добавить до 10 медиа.');
              return;
            }
            write(['channels', post.channelKey, 'static', post.postKey, 'gifs'], next);
          }}>В пост</Button>}
          <Button size="xs" variant="light" disabled={Object.values(record(root['static-media'])).some((item) => record(record(item).source).tenor === gif)}
            onClick={() => {
              const library = record(root['static-media']);
              let index = 1;
              while (Object.hasOwn(library, `tenor-${index}`)) index++;
              write(['static-media', `tenor-${index}`], { name: title.slice(0, 100), source: { tenor: gif } });
            }}>В медиатеку</Button>
        </Paper>)}
      </SimpleGrid>
    </Stack>;
  }

  if (section === 'content-posts') {
    const channelSchema = properties.channels?.additionalProperties;
    const postSchema = channelSchema && resolve(models, channelSchema).properties?.static;
    const available = channels.filter(([, channel]) => ['text', 'announcement'].includes(String(record(channel).type)));
    const key = available.some(([key]) => key === selected) ? selected : available[0]?.[0];
    return <Stack>
      <Select label="Канал публикации" searchable data={available.map(([key, spec]) => ({ value: key, label: String(record(spec).name ?? key) }))}
        value={key ?? null} onChange={(value) => setSelected(value ?? '')} />
      {key ? field(postSchema, ['channels', key, 'static'], record(record(root.channels)[key]).static, 'Посты') :
        <Alert>Сначала добавьте текстовый канал.</Alert>}
    </Stack>;
  }

  if (featureFields[section]) return <Stack>
    {featureFields[section].map((key) => field(properties.guild?.properties?.[key], ['guild', key], record(root.guild)[key]))}
  </Stack>;

  if (section === 'roles' || section === 'channels') {
    const rows = section === 'roles' ? roles : orderedChannels;
    const schema = properties[section]?.additionalProperties;
    const key = rows.some(([key]) => key === selected) ? selected : rows[0]?.[0];
    const value = key ? record(record(root[section])[key]) : undefined;
    function add() {
      if (!schema || !/^[a-zA-Z\d][a-zA-Z\d_-]{0,63}$/.test(newKey) ||
        ['constructor', 'prototype', '__proto__'].includes(newKey) || rows.some(([key]) => key === newKey)) return;
      write([section, newKey], { ...record(startValue(models, schema)), name: newKey });
      setSelected(newKey);
      setNewKey('');
    }
    function move(source: string, target: string) {
      const byPosition = (a: unknown, b: unknown) => Number(record(a).position ?? 0) - Number(record(b).position ?? 0);
      if (!rows.some(([key]) => key === source)) return;
      const ordered = rows.toSorted(([, a], [, b]) => byPosition(a, b));
      const from = ordered.findIndex(([key]) => key === source);
      const to = ordered.findIndex(([key]) => key === target);
      if (from === to || to < 0) return;
      const [moved] = ordered.splice(from, 1);
      const parent = record(ordered.find(([key]) => key === target)?.[1]).parent;
      if (section === 'channels' && record(moved[1]).type !== 'category' && record(moved[1]).parent !== parent) {
        if (typeof parent === 'string') doc.setIn([section, source, 'parent'], parent);
        else doc.deleteIn([section, source, 'parent']);
      }
      ordered.splice(to, 0, moved);
      for (const [index, [id]] of ordered.entries()) doc.setIn([section, id, 'position'], section === 'roles' ? index + 1 : index);
      onChange(doc.toString({ lineWidth: 0 }));
    }

    return <Stack>
      <Title order={2}>{section === 'roles' ? 'Роли' : 'Каналы и категории'}</Title>
      <Group align="end">
        <TextInput label="Ключ нового объекта" value={newKey} onChange={(e) => setNewKey(e.currentTarget.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') add(); }} />
        <Button leftSection={<IconPlus size={16} />} onClick={add} disabled={!newKey}>Добавить</Button>
      </Group>
      {key && value && <div className="resource-workbench">
        <ResourceTree rows={rows} roles={section === 'roles'} selected={key} select={setSelected} reorder={move} />
        <Stack>
          <Group><Button size="xs" color="red" variant="subtle" onClick={() => write([section, key], undefined)}>Убрать объект из конфига</Button></Group>
          {Object.entries(schema ? resolve(models, schema).properties ?? {} : {}).filter(([, model]) =>
            !model['x-editor-visible-for'] || model['x-editor-visible-for'].includes(String(value.type)))
            .map(([name, model]) => field(model, [section, key, name], value[name], labels[name]))}
        </Stack>
      </div>}
    </Stack>;
  }

  return <Stack>{field(properties[section], [section], root[section])}</Stack>;
}
