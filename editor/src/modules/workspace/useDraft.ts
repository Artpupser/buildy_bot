import { useCallback, useEffect, useRef, useState } from 'react';
import { openDraftCache } from '../../infrastructure/drafts';
import type { Draft } from '../../core/types';

type Cache = Awaited<ReturnType<typeof openDraftCache>>;

export const blankDraft: Draft = { yaml: 'version: 1\n', name: 'builder.yml', mode: 'visual' };

export function useDraft() {
  const [draft, setDraft] = useState<Draft>(blankDraft);
  const [ready, setReady] = useState(false);
  const [info, setInfo] = useState('');
  const cache = useRef<Cache | undefined>(undefined);
  const pending = useRef<Draft | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    let active = true;
    void openDraftCache().then(async (storage) => {
      const restored = await storage.restore();
      if (!active) return;
      cache.current = storage;
      if (restored) {
        setDraft(restored);
        setInfo('Черновик восстановлен');
      }
    }).catch(() => { if (active) setInfo('Автосохранение недоступно'); }).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const value = pending.current;
    pending.current = undefined;
    if (value) void cache.current?.save(value).catch(() => setInfo('Черновик не сохранился'));
  }, []);

  useEffect(() => {
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [flush]);

  function update(value: Draft) {
    setDraft(value);
    if (!cache.current) return;
    pending.current = value;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 400);
  }

  async function reset() {
    clearTimeout(timer.current);
    pending.current = undefined;
    setDraft(blankDraft);
    try {
      await cache.current?.clear();
      setInfo('');
    } catch {
      setInfo('Не удалось удалить черновик');
    }
  }

  return { draft, ready, info, update, reset };
}
