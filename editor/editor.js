import { createForm } from './form.js';
import { addIcon } from './icons.js';
import { createSchema } from './form-schema.js';
import { openDraftCache } from './draft-cache.js';
import { buildConfigPrompt } from './ai-prompt.js';

const source = document.querySelector('#source');
const gutter = document.querySelector('#gutter');
const fileInput = document.querySelector('#file-input');
const fileName = document.querySelector('#file-name');
const status = document.querySelector('#status');
const cursor = document.querySelector('#cursor');
const validate = document.querySelector('#validate');
const sectionSelect = document.querySelector('#section-select');
const visualMode = document.querySelector('#visual-mode');
const yamlMode = document.querySelector('#yaml-mode');
const visualArea = document.querySelector('#visual-area');
const sourceArea = document.querySelector('#source-area');
const workspace = document.querySelector('#workspace');
const draftStatus = document.querySelector('#draft-status');
const sizeMeter = document.querySelector('#config-size-meter');
const sizeLabel = document.querySelector('#config-size-label');
const promptButton = document.querySelector('#ai-prompt');
const promptDialog = document.querySelector('#prompt-dialog');
const promptFormat = document.querySelector('#prompt-format');
const promptTask = document.querySelector('#prompt-task');
const promptOutput = document.querySelector('#prompt-output');
const promptStatus = document.querySelector('#prompt-status');
const resetDialog = document.querySelector('#reset-dialog');
let fileRevision = 0;
let mode = 'yaml';
const form = createForm({
  navigation: document.querySelector('#form-navigation'),
  sectionSelect: document.querySelector('#mobile-section'),
  content: document.querySelector('#form-content'),
  onChange: () => changed(),
  onError: (message) => showStatus(message, 'error'),
});
for (const node of document.querySelectorAll('[data-icon]')) addIcon(node, node.dataset.icon);
let byteLimit = 8 * 1024 * 1024;
const encoder = new TextEncoder();
const sizeNumber = new Intl.NumberFormat('ru', { maximumFractionDigits: 2 });
let sizeTimer;
let validation;
let lineCount = 1;
let renderedStart = -1;
let renderedCount = 0;
let models = {};

let cache;
let restored;
let saveTimer;
let saveRevision = 0;
try {
  cache = await openDraftCache();
  restored = await cache.restore();
  if (restored) {
    source.value = restored.yaml;
    fileName.textContent = restored.name;
    draftStatus.textContent = 'Черновик восстановлен';
  }
} catch {
  cache = undefined;
  draftStatus.textContent = 'Автосохранение недоступно';
}

function scheduleSave() {
  if (!cache) return;
  clearTimeout(saveTimer);
  draftStatus.textContent = 'Сохраняем черновик…';
  saveRevision++;
  saveTimer = setTimeout(flushDraft, 400);
}

function flushDraft() {
  if (saveTimer === undefined) return;
  clearTimeout(saveTimer);
  saveTimer = undefined;
  syncForm();
  const revision = saveRevision;
  cache.save({ yaml: source.value, name: fileName.textContent, mode }).then(() => {
    if (revision === saveRevision) draftStatus.textContent = 'Черновик сохранён';
  }).catch(() => {
    if (revision === saveRevision) draftStatus.textContent = 'Черновик не сохранился';
  });
}

window.addEventListener('pagehide', flushDraft);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushDraft();
});

function showStatus(message, kind = '') {
  status.textContent = message;
  status.dataset.kind = kind;
}

function linePosition(content, end) {
  let row = 1;
  let previousEnd = -1;
  let lineEnd = content.indexOf('\n');
  while (lineEnd !== -1 && lineEnd < end) {
    row++;
    previousEnd = lineEnd;
    lineEnd = content.indexOf('\n', lineEnd + 1);
  }
  return { row, column: end - previousEnd };
}

function updateCursor() {
  const { row, column } = linePosition(source.value, source.selectionStart);
  cursor.textContent = `${row}:${column}`;
}

function syncScroll() {
  const lineHeight = 22;
  const start = Math.floor(source.scrollTop / lineHeight);
  const count = Math.max(0, Math.min(lineCount - start, Math.ceil(source.clientHeight / lineHeight) + 2));
  if (start !== renderedStart || count !== renderedCount) {
    gutter.textContent = Array.from({ length: count }, (_, index) => start + index + 1).join('\n');
    renderedStart = start;
    renderedCount = count;
  }
  gutter.style.transform = `translateY(${start * lineHeight - source.scrollTop}px)`;
}

function updateSource() {
  lineCount = linePosition(source.value, source.value.length).row;
  syncScroll();
  updateCursor();
  updateSize();
}

function formatSize(bytes) {
  if (bytes < 1024) return sizeNumber.format(bytes) + ' Б';
  return bytes < 1024 * 1024 ? sizeNumber.format(bytes / 1024) + ' КиБ' : sizeNumber.format(bytes / (1024 * 1024)) + ' МиБ';
}

function updateSize() {
  const bytes = encoder.encode(source.value).byteLength;
  sizeMeter.max = byteLimit;
  sizeMeter.value = bytes;
  sizeMeter.parentElement.dataset.over = String(bytes > byteLimit);
  sizeLabel.textContent = `${formatSize(bytes)} / ${formatSize(byteLimit)}`;
  sizeLabel.title = `${sizeNumber.format(bytes)} байт в UTF-8`;
}

function changed(message = 'Есть изменения', persist = true) {
  validation?.abort();
  validate.disabled = false;
  showStatus(message);
  if (persist) scheduleSave();
  if (mode === 'yaml') updateSource();
  else {
    clearTimeout(sizeTimer);
    sizeTimer = setTimeout(syncForm, 400);
  }
}

function showMode(next) {
  mode = next;
  visualMode.setAttribute('aria-pressed', String(mode === 'visual'));
  yamlMode.setAttribute('aria-pressed', String(mode === 'yaml'));
  visualArea.hidden = mode !== 'visual';
  sourceArea.hidden = mode !== 'yaml';
  sectionSelect.hidden = mode !== 'yaml';
  cursor.hidden = mode !== 'yaml';
  workspace.classList.toggle('is-visual', mode === 'visual');
  if (mode === 'yaml') updateSource();
}

function loadForm() {
  try {
    form.load(source.value, models);
    showMode('visual');
    return true;
  } catch (error) {
    showMode('yaml');
    showStatus(error.message, 'error');
    return false;
  }
}

function syncForm() {
  clearTimeout(sizeTimer);
  if (mode === 'visual') {
    const yaml = form.serialize();
    if (yaml !== undefined) source.value = yaml;
    updateSize();
  }
}

visualMode.addEventListener('click', () => {
  if (mode !== 'visual' && loadForm()) scheduleSave();
});
yamlMode.addEventListener('click', () => {
  if (mode === 'visual') {
    syncForm();
    showMode('yaml');
    scheduleSave();
  }
});

source.addEventListener('input', () => changed());
source.addEventListener('scroll', syncScroll);
source.addEventListener('selectionchange', updateCursor);
new ResizeObserver(syncScroll).observe(source);
source.addEventListener('keydown', (event) => {
  if (event.key !== 'Tab' || event.shiftKey) return;
  event.preventDefault();
  source.setRangeText('  ', source.selectionStart, source.selectionEnd, 'end');
  changed();
});

function blankConfig() {
  fileRevision++;
  source.value = 'version: 1\n';
  source.setSelectionRange(source.value.length, source.value.length);
  source.scrollTop = 0;
  fileName.textContent = 'builder.yml';
  if (mode === 'visual') loadForm();
  else source.focus();
}

document.querySelector('#new').addEventListener('click', () => {
  blankConfig();
  changed('Новая конфигурация');
});

document.querySelector('#reset').addEventListener('click', () => {
  resetDialog.returnValue = '';
  resetDialog.showModal();
});
resetDialog.addEventListener('close', async () => {
  if (resetDialog.returnValue !== 'reset') return;
  clearTimeout(saveTimer);
  saveTimer = undefined;
  const revision = ++saveRevision;
  restored = undefined;
  blankConfig();
  changed('Настройки редактора сброшены', false);
  if (!cache) return;
  try {
    await cache.clear();
    if (revision === saveRevision) draftStatus.textContent = '';
  } catch {
    if (revision === saveRevision) draftStatus.textContent = 'Не удалось удалить локальный черновик';
  }
});

const exportDialog = document.querySelector('#export-dialog');
const exportForm = document.querySelector('#export-form');
const exportFormat = exportForm.elements.namedItem('format');
const compact = exportForm.elements.namedItem('compact');
const zip = exportForm.elements.namedItem('zip');

async function convertConfig(input, body, options = {}) {
  const query = new URLSearchParams({ input, ...options });
  const response = await fetch('/api/config/convert?' + query, {
    method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body,
  });
  if (!response.ok) throw new Error((await response.json()).message);
  return response;
}

document.querySelector('#open').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  const [file] = fileInput.files;
  fileInput.value = '';
  if (!file) return;
  if (file.size > byteLimit) {
    showStatus(`Файл превышает ${formatSize(byteLimit)}.`, 'error');
    return;
  }
  const revision = ++fileRevision;
  try {
    const text = /\.ya?ml$/i.test(file.name)
      ? new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
      : await (await convertConfig(file.name, file)).text();
    if (revision !== fileRevision) return;
    source.value = text;
    source.setSelectionRange(0, 0);
    fileName.textContent = file.name;
    changed('Файл открыт');
    if (mode === 'visual') loadForm();
  } catch (error) {
    if (revision === fileRevision) showStatus(error.message, 'error');
  }
});

exportFormat.addEventListener('change', () => { compact.disabled = exportFormat.value === 'toml'; });
document.querySelector('#export-cancel').addEventListener('click', () => exportDialog.close());
document.querySelector('#download').addEventListener('click', () => {
  syncForm();
  exportDialog.showModal();
});
exportForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  const format = exportFormat.value || 'yml';
  const archive = zip.checked;
  const filename = fileName.textContent.replace(/\.(?:ya?ml|json|toml|zip)$/i, '') + '.' + (archive ? 'zip' : format);
  try {
    const response = await convertConfig('builder.yml', source.value, {
      format, compact: String(!compact.disabled && compact.checked), zip: String(archive),
    });
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
    exportDialog.close();
    showStatus('Файл скачан', 'success');
  } catch (error) {
    exportDialog.close();
    showStatus(error.message, 'error');
  } finally {
    button.disabled = false;
  }
});

function refreshPrompt() {
  promptOutput.value = buildConfigPrompt(promptTask.value, source.value, models, promptFormat.value || 'yml');
  promptStatus.textContent = '';
}

promptButton.addEventListener('click', () => {
  syncForm();
  refreshPrompt();
  promptDialog.showModal();
  promptTask.focus();
});
promptTask.addEventListener('input', refreshPrompt);
promptFormat.addEventListener('change', refreshPrompt);
document.querySelector('#copy-prompt').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(promptOutput.value);
    promptStatus.textContent = 'Промпт скопирован';
  } catch {
    promptOutput.focus();
    promptOutput.select();
    promptStatus.textContent = 'Промпт выделен для копирования';
  }
});

async function validateSource() {
  syncForm();
  validation?.abort();
  const controller = new AbortController();
  validation = controller;
  validate.disabled = true;
  showStatus('Проверяем YAML…');
  try {
    const response = await fetch('/api/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/yaml' },
      body: source.value,
      signal: controller.signal,
    });
    const data = await response.json();
    if (controller.signal.aborted) return;
    if (response.ok && data.valid) showStatus('YAML и ссылки корректны', 'success');
    else showStatus(data.message ?? 'Ошибка проверки YAML.', 'error');
  } catch {
    if (!controller.signal.aborted) showStatus('Не удалось связаться с редактором.', 'error');
  } finally {
    if (validation === controller) validate.disabled = false;
  }
}

validate.addEventListener('click', validateSource);
document.addEventListener('keydown', (event) => {
  if (!document.querySelector('dialog[open]') && event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    void validateSource();
  }
});

sectionSelect.addEventListener('change', () => {
  const name = sectionSelect.value;
  sectionSelect.value = '';
  if (!name) return;
  const content = source.value;
  if (/^\s*(?:\{|\[|%)/.test(content)) {
    showStatus('Добавление разделов поддерживается для YAML с ключами по строкам.', 'error');
    return;
  }
  const topLevel = new RegExp(`^(?:${name}|"${name}"|'${name}')\\s*:`, 'm').exec(content);
  if (topLevel) {
    source.focus();
    source.setSelectionRange(topLevel.index, topLevel.index + topLevel[0].length);
    source.scrollTop = content.slice(0, topLevel.index).split('\n').length * 22 - 22;
    showStatus('Раздел уже есть');
    updateSource();
    return;
  }
  const value = createSchema(models).starter(models.Config.properties[name], { exampleRecords: true });
  const flow = JSON.stringify(value, null, 2).replaceAll('\n', '\n  ');
  source.value = `${content.trimEnd()}\n${name}: ${flow}\n`.trimStart();
  source.focus();
  source.setSelectionRange(source.value.length, source.value.length);
  source.scrollTop = source.scrollHeight;
  changed('Раздел добавлен');
});

fetch('/openapi.json').then((response) => {
  if (!response.ok) throw new Error('Схема недоступна');
  return response.json();
}).then((document) => {
  byteLimit = document['x-editor-file-limit'] ?? byteLimit;
  updateSize();
  models = document.components.schemas;
  for (const name of Object.keys(models.Config.properties)) {
    if (name !== 'version') sectionSelect.add(new Option(name, name));
  }
  sectionSelect.disabled = false;
  visualMode.disabled = false;
  for (const select of [exportFormat, promptFormat]) {
    select.replaceChildren(...document['x-editor-formats'].map((format) => new Option(format.toUpperCase(), format)));
  }
  promptButton.disabled = false;
  if (saveRevision === 0 && (restored ? restored.mode === 'visual' : source.value === 'version: 1\n')) loadForm();
}).catch(() => showStatus('Не удалось загрузить схему разделов.', 'error'));

updateSource();
