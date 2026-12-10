import { ActionIcon, Group, NavLink, Paper, Stack, Text } from '@mantine/core';
import { IconCategory, IconChevronDown, IconChevronUp, IconGripVertical, IconHash, IconMessages, IconMicrophone, IconPhoto, IconSpeakerphone, IconUsers, IconVolume } from '@tabler/icons-react';
import { record } from './schema';

const channelIcons = {
  category: IconCategory, voice: IconVolume, stage: IconMicrophone,
  announcement: IconSpeakerphone, forum: IconMessages, media: IconPhoto,
};

export type ResourceRow = [string, unknown];

export function ResourceTree({ rows, roles = false, selected, select, reorder }: {
  rows: ResourceRow[];
  roles?: boolean;
  selected?: string;
  select?(key: string): void;
  reorder?(key: string, target: string): void;
}) {
  const parentOf = (value: unknown) => record(value).parent;
  const ordered = rows.toSorted(([, a], [, b]) =>
    (Number(record(a).position ?? 0) - Number(record(b).position ?? 0)) * (roles ? -1 : 1));
  const top = roles ? ordered : ordered.filter(([, value]) =>
    !ordered.some(([id, category]) => id === parentOf(value) && record(category).type === 'category'));

  function row([key, value]: ResourceRow, siblings: ResourceRow[]) {
    const index = siblings.findIndex(([id]) => id === key);
    const previous = siblings[index - 1]?.[0];
    const next = siblings[index + 1]?.[0];
    const kind = record(value).type;
    const Icon = roles ? IconUsers : channelIcons[kind as keyof typeof channelIcons] ?? IconHash;
    return <Group key={key} gap={4} wrap="nowrap"
      onDragOver={reorder ? (event) => event.preventDefault() : undefined}
      onDrop={reorder ? (event) => {
        event.preventDefault();
        const source = event.dataTransfer.getData('application/x-builder-resource');
        if (source && source !== key) reorder(source, key);
      } : undefined}>
      {reorder && <ActionIcon variant="subtle" color="gray" aria-label="Перетащить" className="resource-drag-handle" onClick={() => select?.(key)} draggable onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('application/x-builder-resource', key);
      }}><IconGripVertical size={16} aria-hidden /></ActionIcon>}
      {select ? <NavLink label={String(record(value).name ?? key)} active={key === selected} leftSection={<Icon size={16} />}
        onClick={() => select(key)} component="button" /> : <Group px="xs" py={4} gap="xs">
        <Icon size={16} /><Text size="sm">{String(record(value).name ?? key)}</Text>
      </Group>}
      {reorder && key === selected && <>
        <ActionIcon size="sm" variant="subtle" disabled={!previous} aria-label="Переместить выше"
          onClick={() => previous && reorder(key, previous)}><IconChevronUp size={16} /></ActionIcon>
        <ActionIcon size="sm" variant="subtle" disabled={!next} aria-label="Переместить ниже"
          onClick={() => next && reorder(key, next)}><IconChevronDown size={16} /></ActionIcon>
      </>}
    </Group>;
  }

  return <Paper p="xs" withBorder><Stack gap={2}>{top.map((entry) => {
    const [key, value] = entry;
    const children = !roles && record(value).type === 'category' ? ordered.filter(([, item]) => parentOf(item) === key) : [];
    return <Stack key={key} gap={2}>
      {row(entry, top)}
      {children.length > 0 && <Stack gap={2} pl="md">{children.map((child) => row(child, children))}</Stack>}
    </Stack>;
  })}</Stack></Paper>;
}
