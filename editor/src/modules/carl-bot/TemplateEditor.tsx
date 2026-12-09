import { Badge, Button, CopyButton, Group, Paper, SimpleGrid, Stack, Text, Textarea, TextInput } from '@mantine/core';
import { IconCopy, IconEye } from '@tabler/icons-react';
import { useDebouncedValue } from '@mantine/hooks';
import { useEffect, useRef, useState } from 'react';
import { ColorField } from '../../shared/ColorField';
import { DiscordPreview } from '../configuration/DiscordPreview';
import { previewTemplate, snippets } from './tag-preview';
import type { PreviewContext, TemplateEmbed } from './tag-preview';

const defaults: PreviewContext = { user: 'Алекс', server: 'Сервер', channel: 'общий', args: '', members: '128' };

export function TemplateEditor({ source, onChange, limit = 25_000, embed }: {
  source: string; onChange(value: string): void; limit?: number; embed?: TemplateEmbed;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const [context, setContext] = useState(defaults);
  const [delayed] = useDebouncedValue(source, 220);
  const [result, setResult] = useState<Awaited<ReturnType<typeof previewTemplate>>>();
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void previewTemplate(delayed, context, embed).then((value) => {
      if (active) { setResult(value); setError(''); }
    }).catch(() => { if (active) { setResult(undefined); setError('Предпросмотр превысил лимит обработки.'); } });
    return () => { active = false; };
  }, [delayed, context, embed]);

  const colorTag = Array.from(source.matchAll(/\{embed\(color\):(#[\da-f]{6})\}/gi)).at(-1);

  function setTagColor(color: string | undefined) {
    const tag = color ? `{embed(color):${color}}` : '';
    if (colorTag) {
      const start = colorTag.index;
      const next = source.slice(0, start) + tag + source.slice(start + colorTag[0].length);
      if (next.length <= limit) onChange(next);
    } else if (tag) {
      insert(tag);
    }
  }

  function insert(value: string) {
    const start = input.current?.selectionStart ?? source.length;
    const end = input.current?.selectionEnd ?? start;
    const next = source.slice(0, start) + value + source.slice(end);
    if (next.length > limit) return;
    onChange(next);
    requestAnimationFrame(() => { input.current?.focus(); input.current?.setSelectionRange(start + value.length, start + value.length); });
  }

  return <Stack gap="sm">
    <Group justify="space-between"><Badge variant="light">TagScript</Badge>
      <CopyButton value={source}>{({ copy, copied }) =>
        <Button size="xs" variant="subtle" disabled={!source} leftSection={<IconCopy size={14} />} onClick={copy}>
          {copied ? 'Скопировано' : 'Копировать исходник'}
        </Button>}
      </CopyButton>
    </Group>
    <Group gap="sm" align="end">
      <Group gap={5} style={{ flex: '1 1 16rem' }}>{snippets.map((value) =>
        <Button size="compact-xs" variant="default" key={value} onClick={() => insert(value)}>{value}</Button>)}</Group>
      <ColorField label="Цвет в TagScript" value={colorTag?.[1]} clearable onChange={setTagColor} />
    </Group>
    <SimpleGrid cols={{ base: 1, md: 2 }}>
      <Textarea ref={input} label="Исходник TagScript" minRows={7} maxRows={18} autosize
        spellCheck={false} value={source} maxLength={limit} onChange={(e) => onChange(e.currentTarget.value)} />
      <Paper withBorder p="sm" className="carl-preview">
        <Group gap="xs" mb="xs"><IconEye size={16} /><Text size="sm" fw={600}>Предпросмотр</Text></Group>
        <DiscordPreview text={result?.text ?? ''} />
        {result && (result.embed.title || result.embed.description) &&
          <Paper mt="xs" p="sm" style={{ borderInlineStart: `3px solid ${result.embed.color ?? 'var(--mantine-color-indigo-6)'}` }}>
            {result.embed.title && <Text fw={700}>{result.embed.title}</Text>}
            <DiscordPreview text={result.embed.description ?? ''} />
          </Paper>}
        {(error || source.length > 7000 || result?.errors) ?
          <Text c="yellow.4" size="xs">{error || (source.length > 7000 ? 'Показаны первые 7000 символов.' : 'Есть ошибки разбора TagScript.')}</Text> : null}
        <Text c="dimmed" size="xs" mt="xs">Команды Carl-bot и значения, зависящие от Discord, проверяются в официальной панели.</Text>
      </Paper>
    </SimpleGrid>
    <SimpleGrid cols={{ base: 2, sm: 3, md: 5 }}>
      {([['user', 'Участник'], ['server', 'Сервер'], ['channel', 'Канал'], ['args', 'Аргументы'], ['members', 'Участников']] as const)
        .map(([key, label]) => <TextInput key={key} label={label} size="xs" value={context[key]} maxLength={80}
          onChange={(e) => { const value = e.currentTarget.value; setContext((old) => ({ ...old, [key]: value })); }} />)}
    </SimpleGrid>
  </Stack>;
}
