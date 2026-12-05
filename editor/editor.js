import { createForm } from './form.js';
import { addIcon } from './icons.js';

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
let mode = 'yaml';
const form = createForm(
  document.querySelector('#form-navigation'),
  document.querySelector('#form-content'),
  () => changed(),
  (message) => showStatus(message, 'error'),
);
for (const node of document.querySelectorAll('[data-icon]')) addIcon(node, node.dataset.icon);
const byteLimit = 8 * 1024 * 1024;
let validation;
let lineCount = 1;
let renderedStart = -1;
let renderedCount = 0;
let models = {};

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
}

function changed(message = 'Есть изменения') {
  validation?.abort();
  validate.disabled = false;
  showStatus(message);
  if (mode === 'yaml') updateSource();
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
  if (mode === 'visual') {
    const yaml = form.serialize();
    if (yaml !== undefined) source.value = yaml;
  }
}

visualMode.addEventListener('click', () => {
  if (mode !== 'visual') loadForm();
});
yamlMode.addEventListener('click', () => {
  if (mode === 'visual') {
    syncForm();
    showMode('yaml');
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

document.querySelector('#new').addEventListener('click', () => {
  source.value = 'version: 1\n';
  source.setSelectionRange(source.value.length, source.value.length);
  source.scrollTop = 0;
  fileName.textContent = 'builder.yml';
  if (mode === 'visual') loadForm();
  else source.focus();
  changed('Новая конфигурация');
});

document.querySelector('#open').addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  const [file] = fileInput.files;
  fileInput.value = '';
  if (!file) return;
  if (!/\.ya?ml$/i.test(file.name)) {
    showStatus('Выберите файл .yml или .yaml.', 'error');
    return;
  }
  if (file.size > byteLimit) {
    showStatus('Файл превышает 8 МБ.', 'error');
    return;
  }
  try {
    source.value = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    source.setSelectionRange(0, 0);
    fileName.textContent = file.name;
    changed('Файл открыт');
    if (mode === 'visual') loadForm();
  } catch {
    showStatus('Не удалось прочитать файл как UTF-8.', 'error');
  }
});

document.querySelector('#download').addEventListener('click', () => {
  syncForm();
  const content = new Blob([source.value], { type: 'application/yaml' });
  if (content.size > byteLimit) {
    showStatus('Файл превышает 8 МБ.', 'error');
    return;
  }
  const link = document.createElement('a');
  const url = URL.createObjectURL(content);
  link.href = url;
  link.download = fileName.textContent;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
  showStatus('Файл скачан', 'success');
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
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    void validateSource();
  }
});

function starterValue(schema, depth = 0) {
  if (depth > 8) return null;
  if (schema.$ref) return starterValue(models[schema.$ref.split('/').at(-1)], depth + 1);
  if (Object.hasOwn(schema, 'const')) return schema.const;
  if (schema.enum) return schema.enum[0];
  if (schema.anyOf || schema.oneOf) return starterValue((schema.anyOf ?? schema.oneOf)[0], depth + 1);
  switch (schema.type) {
    case 'object':
      if (schema.properties) return Object.fromEntries((schema.required ?? [])
        .map((key) => [key, starterValue(schema.properties[key], depth + 1)]));
      if (schema.additionalProperties?.$ref) {
        return { example: starterValue(schema.additionalProperties, depth + 1) };
      }
      return {};
    case 'array': return [];
    case 'boolean': return false;
    case 'integer':
    case 'number': return schema.minimum ?? 0;
    case 'string': return '';
    default: return null;
  }
}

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
  const value = starterValue(models.Config.properties[name]);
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
  models = document.components.schemas;
  for (const name of Object.keys(models.Config.properties)) {
    if (name !== 'version') sectionSelect.add(new Option(name, name));
  }
  sectionSelect.disabled = false;
  visualMode.disabled = false;
  if (source.value === 'version: 1\n') loadForm();
}).catch(() => showStatus('Не удалось загрузить схему разделов.', 'error'));

updateSource();
