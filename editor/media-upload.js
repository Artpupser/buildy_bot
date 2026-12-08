export function attachMediaUpload(input, profile, onReady, onError) {
  input.accept = {
    library: 'image/*,audio/*,.m4a,.flac',
    guild: 'image/*',
    'role-icon': 'image/png,image/jpeg,image/webp',
    emoji: 'image/*',
    sticker: 'image/*,application/json,.json',
    soundboard: 'audio/*,.m4a,.flac',
  }[profile];
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    const status = document.createElement('span');
    status.className = 'field-hint';
    status.setAttribute('role', 'status');
    status.textContent = 'Оптимизируем медиа…';
    input.after(status);
    input.disabled = true;
    try {
      const response = await fetch('/api/media/optimize?profile=' + profile, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: file,
      });
      const result = await response.json();
      if (!input.isConnected || input.closest('[hidden]')) return;
      if (!response.ok) throw new Error(result.message);
      onReady(result.data, file);
    } catch (issue) {
      if (input.isConnected && !input.closest('[hidden]')) onError(issue.message || 'Не удалось обработать медиа.');
    } finally {
      status.remove();
      input.disabled = false;
      input.value = '';
    }
  });
}
