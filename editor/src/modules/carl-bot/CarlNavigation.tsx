import { Badge, NavLink, Paper, ScrollArea, Stack, Text, TextInput } from '@mantine/core';
import { IconBell, IconMessage2, IconSearch, IconShield, IconUsers } from '@tabler/icons-react';
import type { TablerIcon } from '@tabler/icons-react';
import { useState } from 'react';
import { carlDocs } from '../../../../src/modules/resources/features/carl-catalog';
import type { CarlModule } from '../../../../src/modules/resources/features/carl-catalog';

const groups: { title: string; icon: TablerIcon; modules: readonly CarlModule[] }[] = [
  { title: 'Сервер и модерация', icon: IconShield, modules: ['config', 'automod', 'moderation', 'logging', 'member-dump'] },
  { title: 'Участники и роли', icon: IconUsers, modules: ['greetings', 'autoroles', 'reaction-roles', 'ranks'] },
  { title: 'Сообщения и команды', icon: IconMessage2, modules: ['embeds', 'tags', 'triggers', 'starboard', 'suggestions', 'information'] },
  { title: 'Ленты и уведомления', icon: IconBell, modules: ['feeds', 'autofeeds', 'twitch', 'youtube', 'reminders', 'highlights'] },
  { title: 'Активности', icon: IconUsers, modules: ['polls', 'giveaways', 'fun', 'games', 'misc'] },
];

export function CarlNavigation({ active, counts, onSelect }: {
  active: CarlModule;
  counts: Partial<Record<CarlModule, number>>;
  onSelect(module: CarlModule): void;
}) {
  const [query, setQuery] = useState('');
  const term = query.trim().toLocaleLowerCase('ru');
  const matches = groups.map((group) => ({
    ...group, modules: group.modules.filter((key) => key.includes(term) || carlDocs[key][0].toLocaleLowerCase('ru').includes(term)),
  })).filter((group) => group.modules.length);
  return <Paper p="xs" withBorder component="nav" aria-label="Модули Carl-bot">
    <Stack gap="xs">
      <TextInput aria-label="Поиск модулей Carl-bot" placeholder="Поиск модуля" size="sm"
        leftSection={<IconSearch size={16} aria-hidden />} value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
      <ScrollArea.Autosize mah={{ base: 280, lg: 'calc(100dvh - 13rem)' }} type="auto" offsetScrollbars="present">
        <Stack gap="sm">
          {matches.map(({ title, icon: Icon, modules }) => <Stack key={title} gap={2}>
            <Text size="xs" c="dimmed" fw={700} px="xs">{title}</Text>
            {modules.map((key) => <NavLink key={key} component="button" type="button" active={key === active}
              aria-current={key === active ? 'true' : undefined} data-carl-module={key}
              label={carlDocs[key][0]} leftSection={<Icon size={16} aria-hidden />}
              rightSection={counts[key] ? <Badge variant="light" size="xs">{counts[key]}</Badge> : undefined}
              onClick={() => onSelect(key)} />)}
          </Stack>)}
          {!matches.length && <Text size="sm" c="dimmed" px="xs">Модули не найдены.</Text>}
        </Stack>
      </ScrollArea.Autosize>
    </Stack>
  </Paper>;
}
