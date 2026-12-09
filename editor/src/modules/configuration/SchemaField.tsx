import { Accordion, ActionIcon, Button, Checkbox, FileButton, Group, MultiSelect, NumberInput, Paper, Select, SegmentedControl, Stack, Text, Textarea, TextInput } from '@mantine/core';
import { IconPlus, IconTrash, IconUpload } from '@tabler/icons-react';
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Models, Schema } from '../../core/types';
import { ColorField } from '../../shared/ColorField';
import { DiscordPreview } from './DiscordPreview';
import { EmojiPicker } from './EmojiPicker';
import { labels } from './sections';
import { alternatives, matches, record, referenceChoices, resolve, startValue } from './schema';
import type { ConfigObject, Path } from './schema';

type Props = {
  schema: Schema;
  models: Models;
  root: ConfigObject;
  path: Path;
  value: unknown;
  write(path: Path, value: unknown): void;
  required?: boolean;
  label?: string;
};

const labelFor = (key: string) => labels[key] ?? key;

export function SchemaField(props: Props) {
  const { models, root, value, path, write, required, label = props.schema.title ?? labelFor(String(path.at(-1))) } = props;
  const source = resolve(models, props.schema);
  const variants = alternatives(models, source);
  const nonNull = variants.filter(({ type }) => type !== 'null');
  const current = nonNull.findIndex((variant) => matches(variant, value));
  const schema = nonNull[Math.max(current, 0)] ?? source;
  const nullable = variants.some(({ type }) => type === 'null');
  const choices = source.enum ?? (nonNull.length > 1 && nonNull.every((option) => option.const !== undefined)
    ? nonNull.map((option) => option.const) : schema.enum);
  const description = props.schema.description ?? source.description;
  const set = (next: unknown) => write(path, next);
  const refs = referenceChoices(source['x-editor-ref'] ? source : schema, root);
  const text = typeof value === 'string' ? value : '';
  const array = Array.isArray(value) ? value : [];
  const object = record(value);
  const name = String(path.at(-1));
  const urls = schema.pattern?.startsWith('^data:');
  const textArea = ['text', 'topic', 'description', 'message', 'script', 'settings'].includes(name);
  const emojiMode = source['x-editor-ref'] === 'emojis' ? 'reference' : source['x-editor-inline-emoji'] ? 'inline' :
    ['name', 'description', 'title', 'tags'].includes(name) && path[0] !== 'emojis' ? 'unicode' : undefined;
  const textInput = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const selection = useRef<[number, number]>([text.length, text.length]);
  const [key, setKey] = useState('');
  const [uploadError, setUploadError] = useState('');
  const fields = Object.entries(schema.properties ?? {}).filter(([, field]) =>
    !field['x-editor-visible-for'] || field['x-editor-visible-for'].includes(String(object.type)));
  const item = schema.items && resolve(models, schema.items);
  const itemRefs = item && referenceChoices(item, root);

  function addRecord() {
    if (!schema.additionalProperties || !/^[a-zA-Z\d][a-zA-Z\d_-]{0,63}$/.test(key) ||
      Object.hasOwn(object, key) || ['constructor', 'prototype', '__proto__'].includes(key)) return;
    const initial = startValue(models, schema.additionalProperties);
    if (path.length === 1 && ['roles', 'channels', 'virtual-roles'].includes(String(path[0]))) set({ ...object, [key]: { ...record(initial), name: key } });
    else set({ ...object, [key]: initial });
    setKey('');
  }

  async function upload(file: File | null) {
    if (!file) return;
    try {
      const profiles: Record<string, string> = { roles: 'role-icon', 'virtual-roles': 'role-icon', emojis: 'emoji', soundboard: 'soundboard', stickers: 'sticker', 'static-media': 'library' };
      const profile = profiles[String(path[0])] ?? 'guild';
      const response = await fetch(`/api/media/optimize?profile=${profile}`, {
        method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file,
      });
      const result = await response.json() as { data?: string; message?: string };
      if (!response.ok || !result.data) throw new Error(result.message ?? 'Не удалось обработать файл.');
      set(result.data);
      setUploadError('');
    } catch (error) { setUploadError(error instanceof Error ? error.message : 'Ошибка загрузки.'); }
  }

  function child(key: string | number, model: Schema, childValue: unknown, childRequired = false) {
    return <SchemaField key={key} {...props} schema={model} path={[...path, key]} value={childValue}
      label={undefined} required={childRequired} />;
  }

  const withValues = (options: { value: string; label: string }[], values: string[]) =>
    [...options, ...values.filter((value) => !options.some((entry) => entry.value === value)).map((value) => ({ value, label: value }))];
  function updateSelection(event: React.SyntheticEvent<HTMLInputElement | HTMLTextAreaElement>) {
    const { value, selectionStart, selectionEnd } = event.currentTarget;
    selection.current = [selectionStart ?? value.length, selectionEnd ?? value.length];
  }

  const emoji = emojiMode && <EmojiPicker emojis={root.emojis} label={label} mode={emojiMode} choose={(value) => {
    const [start, end] = selection.current;
    set(emojiMode === 'reference' ? value : text.slice(0, start) + value + text.slice(end));
    selection.current = [start + value.length, start + value.length];
    requestAnimationFrame(() => { textInput.current?.focus(); textInput.current?.setSelectionRange(...selection.current); });
  }} />;
  let input: ReactNode;
  if (source['x-editor-permissions']) {
    const groups = [{ id: 'all', title: 'Все права' }, ...(source['x-editor-permission-groups'] ?? [])];
    input = <Stack gap="xs">
      <Text fw={600} size="sm">{label}</Text>
      {groups.map(({ id, title }) => <Group key={id} gap="xs">
        <Text size="sm" miw={150}>{title}</Text>
        {([[1, 'Разрешить'], [-1, 'Запретить'], [0, 'Сбросить']] as const).map(([state, name]) =>
          <Button size="compact-xs" variant="light" key={state} onClick={() => {
            const updated = fields.filter(([, field]) => !field.deprecated && (id === 'all' || field['x-editor-group'] === id));
            set({ ...object, ...Object.fromEntries(updated.map(([key]) => [key, state])) });
          }}>{name}</Button>)}
      </Group>)}
      <Accordion variant="separated">{groups.slice(1).map(({ id, title }) => <Accordion.Item key={id} value={id}>
        <Accordion.Control>{title}</Accordion.Control>
        <Accordion.Panel>{fields.filter(([, field]) => !field.deprecated && field['x-editor-group'] === id)
          .map(([key, field]) => child(key, field, object[key]))}</Accordion.Panel>
      </Accordion.Item>)}</Accordion>
    </Stack>;
  } else if (choices?.length === 3 && choices.includes(-1) && choices.includes(0) && choices.includes(1)) input = <Stack gap={4}>
    <Text size="sm" fw={500}>{label}</Text>
    <SegmentedControl aria-label={label} value={value === undefined ? '' : String(value)} onChange={(next) => set(next === '' ? undefined : Number(next))}
      data={[{ value: '-1', label: 'Нет' }, { value: '0', label: 'Сброс' }, { value: '1', label: 'Да' }, { value: '', label: 'Наследовать' }]} />
  </Stack>;
  else if (value === null) input = <Button size="xs" variant="default" onClick={() => set(startValue(models, schema))}>Задать значение</Button>;
  else if (choices) input = <Select label={label} data={choices.map((item, index) => ({
    value: String(index), label: source['x-editor-labels']?.[String(item)] ?? String(item),
  }))} value={choices.includes(value as never) ? String(choices.indexOf(value as never)) : null}
    onChange={(index) => set(index === null ? undefined : choices[Number(index)])} />;
  else if (emojiMode !== 'reference' && (source['x-editor-ref'] || schema['x-editor-ref'])) input = <Select label={label} searchable clearable
    data={withValues(refs, text ? [text] : [])} value={text || null} onChange={(next) => set(next ?? undefined)} />;
  else if (schema['x-editor-color']) input = <ColorField label={label} value={text || undefined} onChange={set} />;
  else if (schema.type === 'boolean') input = <Checkbox label={label} checked={value === true} onChange={(e) => set(e.currentTarget.checked)} />;
  else if (schema.type === 'number' || schema.type === 'integer') input = <NumberInput label={label}
    value={typeof value === 'number' ? value : ''} min={schema.minimum} max={schema.maximum}
    onChange={(next) => set(next === '' ? undefined : Number(next))} />;
  else if (schema.type === 'array' && item) {
    if (item['x-editor-ref'] || item.enum?.every((entry) => typeof entry === 'string')) {
      const entries = (itemRefs?.length ? itemRefs : item.enum?.map((entry) => ({ value: String(entry), label: String(entry) }))) ?? [];
      input = <MultiSelect label={label} searchable value={array.map(String)} data={withValues(entries, array.map(String))}
        onChange={set} />;
    } else input = <Stack gap="xs">
      <Text fw={600} size="sm">{label}</Text>
      {array.map((entry, index) => <Group key={String([...path, index])} align="start" wrap="nowrap">
        <Stack style={{ flex: 1 }}>{child(index, item, entry, true)}</Stack>
        <ActionIcon color="red" variant="subtle" aria-label="Удалить элемент" onClick={() => set(array.filter((_, n) => n !== index))}><IconTrash size={16} /></ActionIcon>
      </Group>)}
      <Button variant="light" size="xs" leftSection={<IconPlus size={14} />} onClick={() => set([...array, startValue(models, item)])}>Добавить элемент</Button>
    </Stack>;
  } else if (schema.type === 'object' && schema.additionalProperties) input = <Stack gap="xs">
    <Text fw={600} size="sm">{label}</Text>
    <Accordion variant="separated">{Object.entries(object).map(([key, entry]) => <Accordion.Item key={key} value={key}>
      <Accordion.Control>{String(record(entry).name ?? key)}</Accordion.Control>
      <Accordion.Panel>{child(key, schema.additionalProperties as Schema, entry)}</Accordion.Panel>
    </Accordion.Item>)}</Accordion>
    <Group align="end"><TextInput label="Ключ новой записи" value={key} onChange={(e) => setKey(e.currentTarget.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') addRecord(); }} />
    <Button size="xs" onClick={addRecord} disabled={!key || Object.hasOwn(object, key)}>Добавить</Button></Group>
  </Stack>;
  else if (schema.type === 'object') input = <Stack gap="sm">
    <Text fw={600} size="sm">{label}</Text>
    {value === undefined ? <Button size="xs" variant="default" onClick={() => set(startValue(models, schema))}>Настроить</Button> :
      fields.map(([key, field]) => child(key, field, object[key], schema.required?.includes(key)))}
  </Stack>;
  else input = <Stack gap="xs">
    {textArea ? <Textarea label={label} ref={(node) => { textInput.current = node; }} onSelect={updateSelection} value={text} autosize minRows={2} maxRows={12}
      maxLength={schema.maxLength} onChange={(e) => set(e.currentTarget.value)} />
      : <TextInput label={label} ref={(node) => { textInput.current = node; }} onSelect={updateSelection} value={text} maxLength={schema.maxLength}
        onChange={(e) => set(e.currentTarget.value)} />}
    {urls && <FileButton onChange={upload} accept="image/*,audio/*,application/json">{(props) =>
      <Button {...props} size="xs" variant="default" leftSection={<IconUpload size={15} />}>Загрузить файл</Button>}</FileButton>}
    {uploadError && <Text c="red.4" size="xs">{uploadError}</Text>}

  </Stack>;

  return <Paper withBorder p="sm">
    <Stack gap={6}>
      {!choices && nonNull.length > 1 && !(source['x-editor-ref'] || schema['x-editor-ref']) &&
        <Select label={`Формат · ${label}`} data={nonNull.map((item, index) => ({
          value: String(index), label: Object.keys(item.properties ?? {}).join(', ') || item.type || String(index + 1),
        }))} value={String(Math.max(0, current))} onChange={(index) => {
          if (index !== null) set(startValue(models, nonNull[Number(index)]));
        }} />}
      {input}
      {value !== null && emoji}
      {path.at(-2) === 'static' && <DiscordPreview text={String(record(object.content).text ?? '')} root={root} post={object} />}
      {description && <Text size="xs" c="dimmed">{description}</Text>}
      <Group gap="xs">
        {nullable && value !== null && <Button size="compact-xs" variant="subtle" onClick={() => set(null)}>Очистить</Button>}
        {!required && value !== undefined && <Button size="compact-xs" variant="subtle" color="red" onClick={() => set(undefined)}>Убрать из конфига</Button>}
      </Group>
    </Stack>
  </Paper>;
}
