const lifetime = 24 * 60 * 60 * 1000;

export async function openDraftCache() {
  const request = indexedDB.open('discord-builder-editor', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('drafts');
  const db = await new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Хранилище черновика занято.'));
  });
  db.onversionchange = () => db.close();

  function access(mode, run) {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('drafts', mode);
      const operation = run(transaction.objectStore('drafts'));
      transaction.oncomplete = () => resolve(operation.result);
      transaction.onabort = () => reject(transaction.error);
    });
  }

  return {
    async restore() {
      const draft = await access('readonly', (store) => store.get('current'));
      if (!draft) return;
      if (typeof draft.yaml !== 'string' || typeof draft.name !== 'string' || !(draft.expires > Date.now())) {
        await access('readwrite', (store) => store.delete('current'));
        return;
      }
      return draft;
    },
    save(draft) {
      return access('readwrite', (store) => store.put({ ...draft, expires: Date.now() + lifetime }, 'current'));
    },
    clear() {
      return access('readwrite', (store) => store.delete('current'));
    },
  };
}
