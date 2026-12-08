import type { Ledger } from './state.service.js';

export function lookupId(ledger: Ledger, kind: 'roles' | 'channels' | 'emojis', key: string): string {
  const id = ledger.id(kind, key);
  if (!id) throw new Error(`Объект «${key}» (${kind}) ещё не настроен.`);
  return id;
}
