import { openDB } from 'idb';
import type { DBSchema } from 'idb';
import type { Draft } from '../core/types';

interface DraftDatabase extends DBSchema {
  drafts: { key: string; value: Draft & { expires: number } };
}

export async function openDraftCache() {
  const db = await openDB<DraftDatabase>('discord-builder-editor', 1, {
    upgrade(database) { database.createObjectStore('drafts'); },
    blocking() { window.location.reload(); },
  });
  const key = 'current';
  return {
    async restore() {
      const draft = await db.get('drafts', key);
      if (!draft) return;
      if (draft.expires > Date.now() && typeof draft.yaml === 'string' && typeof draft.name === 'string') return draft;
      await db.delete('drafts', key);
    },
    save(draft: Draft) {
      return db.put('drafts', { ...draft, expires: Date.now() + 86_400_000 }, key);
    },
    clear() { return db.delete('drafts', key); },
  };
}
