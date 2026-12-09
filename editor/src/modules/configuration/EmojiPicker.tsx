import { ActionIcon, Button, Image, Modal, SegmentedControl, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconMoodSmile } from '@tabler/icons-react';
import { useState } from 'react';
import { record } from './schema';
import { emojiImageSource } from './emoji-media';

type Catalog = { groups: Record<string, [string, string, string, string][]> };
let catalog: Promise<Catalog> | undefined;
const rowsPerPage = 96;
const tabs = [{ label: 'Unicode', value: 'unicode' }, { label: 'Серверные', value: 'server' }, { label: 'Код Discord', value: 'code' }];

export function EmojiPicker({ emojis, choose, mode, label }: {
  emojis: unknown; choose(value: string): void; mode: 'unicode' | 'inline' | 'reference'; label: string;
}) {
  const [opened, { open, close }] = useDisclosure();
  const [tab, setTab] = useState('unicode');
  const [groups, setGroups] = useState<Catalog['groups']>();
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(rowsPerPage);
  const [error, setError] = useState(false);

  function show() {
    setError(false);
    setQuery('');
    setTab('unicode');
    setLimit(rowsPerPage);
    open();
    catalog ??= fetch('/assets/emoji-catalog.json').then((response) => {
      if (!response.ok) throw new Error('Emoji catalog');
      return response.json() as Promise<Catalog>;
    });
    void catalog.then((data) => setGroups(data.groups)).catch(() => { catalog = undefined; setError(true); });
  }

  function pick(value: string) {
    choose(value);
    close();
  }

  const search = query.trim().toLocaleLowerCase();
  const options = (tab === 'server' ? Object.entries(record(emojis)).map(([key, spec]) => {
    const name = String(record(spec).name ?? key);
    const value = mode === 'reference' ? `@emoji:${key}` : `{{emoji:${key}}}`;
    return { value, name, visible: `:${name}:`, image: emojiImageSource(spec), searchable: `${name} ${key}` };
  }) : Object.values(groups ?? {}).flat().map(([value, name, translated, keywords]) =>
    ({ value, name: translated || name, visible: value, image: undefined, searchable: [name, translated, keywords, value].join(' ') })))
    .filter(({ searchable }) => searchable.toLocaleLowerCase().includes(search));

  return <>
    <ActionIcon size="lg" variant="subtle" aria-label={`Эмодзи — ${label}`} aria-haspopup="dialog" onClick={show}><IconMoodSmile size={19} /></ActionIcon>
    <Modal opened={opened} onClose={close} title={`Эмодзи — ${label}`} size="lg">
      <Stack>
        {mode !== 'unicode' && <SegmentedControl data={mode === 'inline' ? tabs : tabs.slice(0, 2)} value={tab}
          onChange={(value) => { setTab(value); setQuery(''); setLimit(rowsPerPage); }} />}
        <TextInput label={tab === 'code' ? 'Код Discord' : 'Поиск эмодзи'} value={query} data-autofocus
          onChange={(event) => { setQuery(event.currentTarget.value); setLimit(rowsPerPage); }} />
        {tab === 'code' ? <Button disabled={!/^<a?:[a-zA-Z0-9_]{2,32}:\d{17,20}>$/.test(query.trim())}
          onClick={() => pick(query.trim())}>Вставить</Button> : <>
          {error && tab === 'unicode' && <Text c="red">Не удалось загрузить каталог эмодзи.</Text>}
          <Text size="xs" c="dimmed">{options.length ? `Показано ${Math.min(options.length, limit)} из ${options.length}`
            : groups || tab === 'server' ? 'Эмодзи не найдены.' : 'Загружаем каталог…'}</Text>
          <SimpleGrid cols={{ base: 6, sm: 8 }} spacing="xs">
            {options.slice(0, limit).map(({ value, name, visible, image }) =>
              <Button key={value} variant="light" px={4} title={name} aria-label={name} onClick={() => pick(value)}>{image ? <Image src={image} alt={name} w={24} h={24} fit="contain" /> : visible}</Button>)}
          </SimpleGrid>
          {options.length > limit && <Button variant="light" onClick={() => setLimit(limit + rowsPerPage)}>Показать ещё</Button>}
        </>}
      </Stack>
    </Modal>
  </>;
}
