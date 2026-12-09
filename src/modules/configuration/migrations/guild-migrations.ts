import { channelTypes } from '../../resources/channels/channel-types.js';
import type { Config } from '../schemas/config.schema.js';
import type { Ledger } from '../../state/state.service.js';
import type { fetchStructure } from '../../snapshots/snapshot.repository.js';

type Migration = { kind: 'channels' | 'roles'; key: string; id: string };

export function planMigrations(guildId: string, config: Config, ledger: Ledger, snapshot: Awaited<ReturnType<typeof fetchStructure>>) {
  const planned: Migration[] = [];
  for (const kind of ['channels', 'roles'] as const) {
    const explicit = config.migrations?.[kind];
    const origin = config.origin?.guild === guildId ? config.origin[kind] : undefined;
    const ids = new Set<string>();
    for (const key of Object.keys(config[kind] ?? {})) {
      const current = ledger.id(kind, key);
      const inline = config[kind]?.[key]?.id;
      const requested = inline ?? explicit?.[key];
      const embedded = key.match(kind === 'channels' ? /^channel-(\d{17,20})$/ : /^role-(\d{17,20})$/)?.[1];
      const id = requested ?? (!current ? origin?.[key] ?? embedded : undefined);
      if (!id) continue;

      const source = snapshot[kind].find((item) => item.id === id);
      if (!source && (inline || !requested)) continue;
      if (!source || id === guildId || ('managed' in source && source.managed) || ledger.data.replacements[id]) {
        throw new Error(`Объект «${key}» с Discord ID ${id} недоступен для миграции на этом сервере.`);
      }
      const target = config.channels?.[key];
      const targetType = target && channelTypes[target.type];
      const convertible = 'type' in source && [0, 5].includes(source.type) && (targetType === 0 || targetType === 5);
      if ('type' in source && source.type !== targetType && !(inline && convertible)) {
        throw new Error(`Для миграции «${key}» сохраните тип существующего канала.`);
      }
      const owner = ledger.key(kind, id);
      if ((!inline && current && current !== id) || (owner && owner !== key && Object.hasOwn(config[kind] ?? {}, owner)) || ids.has(id)) {
        throw new Error(`Конфликт привязок для «${key}» и Discord ID ${id}.`);
      }
      ids.add(id);
      if (!inline && requested && kind === 'channels' && config.channels?.[key]?.['on-change'] === 'recreate') {
        throw new Error(`Для миграции канала «${key}» укажите on-change: reconfig.`);
      }
      if (current !== id) planned.push({ kind, key, id });
    }
  }
  return planned;
}
