import { Alert, Select, Stack, Title } from '@mantine/core';
import { useState } from 'react';
import { boostBitrateLimits } from '../../../../src/modules/resources/channels/channel-types';
import type { Models } from '../../core/types';
import { record, resolve } from './schema';
import type { ConfigObject, Path } from './schema';
import { SchemaField } from './SchemaField';

export function BoostEditor({ level, models, root, write }: {
  level: 2 | 3; models: Models; root: ConfigObject; write(path: Path, value: unknown): void;
}) {
  const [roleKey, setRole] = useState('');
  const [channelKey, setChannel] = useState('');
  const properties = models.Config?.properties ?? {};
  const roles = (['roles', 'virtual-roles'] as const).flatMap((kind) =>
    Object.entries(record(root[kind])).map(([key, spec]) => ({ kind, key, spec: record(spec), value: `${kind}/${key}` })));
  const role = roles.find(({ value }) => value === roleKey) ?? roles[0];
  const channels = Object.entries(record(root.channels)).filter(([, spec]) => record(spec).type === 'voice');
  const channel = channels.find(([key]) => key === channelKey) ?? channels[0];
  const channelSchema = properties.channels?.additionalProperties;
  const bitrate = channelSchema && resolve(models, channelSchema).properties?.bitrate;
  const roleSchema = role && properties[role.kind]?.additionalProperties;
  const icon = roleSchema && resolve(models, roleSchema).properties?.icon;
  const banner = properties.guild?.properties?.banner;
  const savedBanner = record(root.guild).banner;
  const hasGif = typeof savedBanner === 'string' && savedBanner.startsWith('data:image/gif;');
  const label = level === 2 ? 'Статический баннер' : 'Анимированный баннер';

  return <Stack>
    {banner && <Stack gap="xs">
      {(level === 2 && hasGif || level === 3 && typeof savedBanner === 'string' && !hasGif) &&
        <Alert variant="light">{level === 2 ? 'Сейчас в конфиге GIF. Статическое изображение заменит его.' : 'Сейчас в конфиге статический баннер. Загрузка GIF заменит его.'}</Alert>}
      <SchemaField schema={banner} models={models} path={['guild', 'banner']} root={root} value={savedBanner}
        write={write} label={label} mediaFormat={level === 2 ? 'png' : 'gif'} />
    </Stack>}
    {level === 2 && <Stack gap="xs">
      <Title order={3} size="h4">Значки ролей</Title>
      {role && icon ? <>
        <Select label="Роль для значка" searchable allowDeselect={false} value={role.value}
          data={roles.map(({ kind, key, spec, value }) =>
            ({ value, label: `${String(spec.name ?? key)}${kind === 'virtual-roles' ? ' · шаблон' : ''}` }))}
          onChange={(value) => setRole(value ?? '')} />
        <SchemaField key={role.value} schema={icon} models={models} path={[role.kind, role.key, 'icon']} root={root}
          value={role.spec.icon} write={write} />
      </> : <Alert>Добавьте роль, чтобы назначить значок.</Alert>}
    </Stack>}
    <Stack gap="xs">
      <Title order={3} size="h4">Голосовые каналы</Title>
      {channel && bitrate ? <>
        <Select label="Канал для настройки битрейта" searchable allowDeselect={false} value={channel[0]}
          data={channels.map(([value, spec]) => ({ value, label: String(record(spec).name ?? value) }))}
          onChange={(value) => setChannel(value ?? '')} />
        <SchemaField key={channel[0]} schema={{ ...bitrate, maximum: boostBitrateLimits[level] }} models={models}
          path={['channels', channel[0], 'bitrate']} root={root} value={record(channel[1]).bitrate} write={write}
          label={`Битрейт до ${boostBitrateLimits[level] / 1000} кбит/с`} />
      </> : <Alert>Добавьте голосовой канал, чтобы настроить битрейт.</Alert>}
    </Stack>
  </Stack>;
}
