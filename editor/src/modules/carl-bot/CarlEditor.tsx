import {
  Anchor, Button, CopyButton, Group, MultiSelect, NavLink, Paper, Select, SimpleGrid, Stack, Text,
  Textarea, TextInput, Title,
} from '@mantine/core';
import { IconCopy, IconExternalLink, IconFileSettings, IconPlus, IconTrash } from '@tabler/icons-react';
import { useMemo, useRef, useState } from 'react';
import { parseDocument, isMap } from 'yaml';
import { carlDocs } from '../../../../src/modules/resources/features/carl-catalog';
import type { CarlModule } from '../../../../src/modules/resources/features/carl-catalog';
import type { Config } from '../../../../src/modules/configuration/schemas/config.schema';
import type { Models } from '../../core/types';
import { ColorField } from '../../shared/ColorField';
import { CarlModuleFields } from './CarlModuleFields';
import { CarlNavigation } from './CarlNavigation';
import { TemplateEditor } from './TemplateEditor';
import type { TemplateEmbed } from './tag-preview';

type Carl = NonNullable<Config['carl-bot']>;
type Setup = NonNullable<NonNullable<Carl['modules']>[CarlModule]>[number];
const emptySetup: Setup = { name: '' };
const scriptModules = new Set<CarlModule>(['greetings', 'tags', 'triggers', 'embeds', 'autofeeds', 'twitch', 'youtube']);

function EmbedFields({ value, onChange }: { value?: TemplateEmbed; onChange(value: TemplateEmbed): void }) {
  return <SimpleGrid cols={{ base: 1, md: 3 }}>
    <TextInput label="Заголовок Embed" value={value?.title ?? ''} maxLength={256}
      onChange={(e) => onChange({ ...value, title: e.currentTarget.value || undefined })} />
    <TextInput label="Описание Embed" value={value?.description ?? ''} maxLength={4096}
      onChange={(e) => onChange({ ...value, description: e.currentTarget.value || undefined })} />
    <ColorField label="Цвет Embed" value={value?.color} clearable onChange={(color) => onChange({ ...value, color })} />
  </SimpleGrid>;
}

export function CarlEditor({ yaml, models, onChange, onError }: {
  yaml: string; models: Models; onChange(value: string): void; onError(message: string): void;
}) {
  const [module, setModule] = useState<CarlModule>('greetings');
  const [selected, setSelected] = useState(0);
  const known = useRef<{ yaml: string; doc: ReturnType<typeof parseDocument> } | undefined>(undefined);
  const { doc, root } = useMemo(() => {
    const doc = known.current?.yaml === yaml ? known.current.doc : parseDocument(yaml);
    known.current = { yaml, doc };
    if (doc.errors.length || !isMap(doc.contents)) return { doc, root: undefined };
    try { return { doc, root: doc.toJS({ maxAliasCount: 0 }) as Config }; }
    catch { return { doc, root: undefined }; }
  }, [yaml]);

  if (!root) return <Text c="red.4">Исправьте YAML перед редактированием Carl-bot.</Text>;
  const carl = root['carl-bot'] ?? {};
  const roles = Object.entries(root.roles ?? {}).map(([value, role]) => ({ value, label: role?.name ?? value }));
  const channels = Object.entries(root.channels ?? {}).filter(([, channel]) => channel)
    .map(([value, channel]) => ({ value, label: channel.name ?? value, type: channel.type }));
  const textChannels = channels.filter(({ type }) => type === 'text');
  const choice = (choices: { value: string; label: string }[], values: string[]) =>
    [...choices, ...values.filter((value) => !choices.some((item) => item.value === value)).map((value) => ({ value, label: value }))];
  const items = carl.modules?.[module] ?? [];
  const item = items[selected];
  const schema = models.Config?.properties?.['carl-bot'];
  const label = carlDocs[module][0];

  function write(path: (string | number)[], value: unknown) {
    try {
      if (value === undefined) doc.deleteIn(['carl-bot', ...path]);
      else doc.setIn(['carl-bot', ...path], value);
      const next = doc.toString({ lineWidth: 0 });
      known.current = { yaml: next, doc };
      onChange(next);
    } catch (error) { onError(error instanceof Error ? error.message : 'Не удалось сохранить настройку.'); }
  }

  function editItem(change: Partial<Setup>) {
    if (item) write(['modules', module, selected], { ...item, ...change });
  }

  const welcome = carl.welcome;
  const handoff = {
    ...carl, modules: Object.fromEntries(Object.entries(carl.modules ?? {}).filter(([, entries]) => entries.length)),
  };
  const embedJson = item?.embed ? JSON.stringify({
    embed: { ...item.embed, color: item.embed.color ? Number.parseInt(item.embed.color.slice(1), 16) : undefined },
  }, null, 2) : '';

  return <Stack className="carl-workspace" p="lg" gap="lg">
    <Group justify="space-between">
      <div>
        <Title order={2}>Carl-bot</Title>
        <Text size="sm" c="dimmed">{schema?.description}</Text>
      </div>
      <Group gap="xs">
        <CopyButton value={JSON.stringify(handoff, null, 2)}>{({ copy, copied }) =>
          <Button variant="light" onClick={copy} leftSection={<IconCopy size={16} />}>{copied ? 'Скопировано' : 'Копировать настройки'}</Button>}
        </CopyButton>
        <Button component="a" href="https://carl.gg/" target="_blank" rel="noopener noreferrer"
          variant="default" rightSection={<IconExternalLink size={16} />}>Панель Carl-bot</Button>
      </Group>
    </Group>
    <div className="carl-layout">
      <CarlNavigation active={module} onSelect={(value) => { setModule(value); setSelected(0); }}
        counts={Object.fromEntries(Object.entries(carl.modules ?? {}).map(([key, entries]) => [key, entries.length]))} />
      <Stack gap="lg" className="carl-settings">
        <Group justify="space-between">
          <Title order={3}>{label}</Title>
          <Anchor href={`https://docs.carl.gg/#/${carlDocs[module][1]}`} target="_blank" rel="noopener noreferrer" size="sm">Официальная инструкция ↗</Anchor>
        </Group>
        {module === 'moderation' && <SimpleGrid cols={{ base: 1, md: 2 }}>
          <Select label="Роль модератора" data={choice(roles, carl.moderation?.role ? [carl.moderation.role] : [])}
            value={carl.moderation?.role ?? null} searchable clearable onChange={(role) => write(['moderation', 'role'], role ?? undefined)} />
          <Select label="Канал журнала" data={choice(textChannels, carl.moderation?.['log-channel'] ? [carl.moderation['log-channel']] : [])}
            value={carl.moderation?.['log-channel'] ?? null} searchable clearable
            onChange={(channel) => write(['moderation', 'log-channel'], channel ?? undefined)} />
        </SimpleGrid>}
        {module === 'autoroles' && <MultiSelect label="Автороли" data={choice(roles, carl.autoroles ?? [])}
          value={carl.autoroles ?? []} searchable onChange={(values) => write(['autoroles'], values)} />}
        {module === 'greetings' && <Paper withBorder p="md"><Stack>
          <Select label="Канал приветствий" data={choice(textChannels, welcome?.channel ? [welcome.channel] : [])}
            value={welcome?.channel || null} searchable clearable
            onChange={(channel) => write(['welcome'], channel ? { ...welcome, channel, message: welcome?.message ?? 'Привет, {mention}!' } : undefined)} />
          {welcome && <>
            <EmbedFields value={welcome.embed} onChange={(embed) => write(['welcome', 'embed'], embed)} />
            <TemplateEditor source={welcome.message ?? ''} limit={2000} embed={welcome.embed} onChange={(message) => write(['welcome', 'message'], message)} />
          </>}
        </Stack></Paper>}
        <Stack gap="xs">
          <Group justify="space-between">
            <Title order={4} size="h5">Подготовленные настройки</Title>
            <Button size="sm" leftSection={<IconPlus size={16} />} onClick={() => {
              write(['modules', module], [...items, { ...emptySetup, name: `Настройка ${items.length + 1}` }]);
              setSelected(items.length);
            }}>Добавить настройку</Button>
          </Group>
          {items.length > 0 && <SimpleGrid cols={{ base: 1, sm: 2, xl: 3 }} spacing="xs">
            {items.map((entry, index) => <Paper key={String(index)} withBorder className="carl-entry">
              <NavLink component="button" active={index === selected} aria-pressed={index === selected}
                leftSection={<IconFileSettings size={16} aria-hidden />} label={entry.name || `Настройка ${index + 1}`}
                onClick={() => setSelected(index)} />
            </Paper>)}
          </SimpleGrid>}
        </Stack>
        {item && <Paper withBorder p="md"><Stack>
          <SimpleGrid cols={{ base: 1, md: 3 }}>
            <TextInput label="Название настройки" maxLength={100} value={item.name} onChange={(e) => editItem({ name: e.currentTarget.value })} />
            <Select label="Канал" searchable clearable data={choice(channels, item.channel ? [item.channel] : [])}
              value={item.channel ?? null} onChange={(channel) => editItem({ channel: channel ?? undefined })} />
            <MultiSelect label="Роли" searchable data={choice(roles, item.roles ?? [])} value={item.roles ?? []}
              onChange={(values) => editItem({ roles: values })} />
          </SimpleGrid>
          <CarlModuleFields module={module} options={item.options} onChange={(options) => editItem({ options })} />
          {item.settings !== undefined && <Textarea label="Заметка из старого черновика" autosize minRows={2}
            maxLength={8000} value={item.settings} onChange={(e) => editItem({ settings: e.currentTarget.value || undefined })} />}
          {scriptModules.has(module) && <>
            <EmbedFields value={item.embed} onChange={(embed) => editItem({ embed })} />
            <TemplateEditor source={item.script ?? ''} embed={item.embed} onChange={(script) => editItem({ script: script || undefined })} />
          </>}
          <Group justify="space-between">
            {embedJson && <CopyButton value={embedJson}>{({ copy, copied }) => <Button onClick={copy} variant="light">
              {copied ? 'Скопировано' : 'Копировать Embed JSON'}</Button>}</CopyButton>}
            <Button variant="subtle" color="red" leftSection={<IconTrash size={16} />} onClick={() => {
              write(['modules', module], items.filter((_, index) => index !== selected));
              setSelected(Math.max(0, selected - 1));
            }}>Удалить настройку</Button>
          </Group>
        </Stack></Paper>}
      </Stack>
    </div>
  </Stack>;
}
