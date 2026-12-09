import { Alert, Button, Checkbox, CopyButton, Group, Loader, Modal, Select, Stack, Text, Textarea } from '@mantine/core';
import { IconCopy, IconDownload } from '@tabler/icons-react';
import { useEffect, useMemo, useState } from 'react';
import { compactFormats, configFileExtensions } from '../../../../src/shared/constants/config-formats';
import type { Draft, Format, Models } from '../../core/types';
import { convertConfig } from '../../infrastructure/api';
import { download } from '../../shared/download';
import { formatSize } from '../../shared/format-size';


type State = 'export' | 'prompt' | 'reset' | undefined;
type ExportRequest = { yaml: string; format: Format; compact: boolean; zip: boolean };
type ExportResult = { request: ExportRequest } & ({ file: Blob } | { error: string });
type PromptRequest = { task: string; yaml: string; models: Models; format: Format };
type PromptResult = { request: PromptRequest } & ({ prompt: string } | { error: string });

const extensions = new Set<string>(configFileExtensions);

function exportFilename(name: string, extension: string) {
  const suffix = name.lastIndexOf('.');
  const basename = suffix > 0 && extensions.has(name.slice(suffix + 1).toLowerCase()) ? name.slice(0, suffix) : name;
  return `${basename}.${extension}`;
}

export function Dialogs({ opened, close, draft, models, formats, reset, onStatus }: {
  opened: State; close(): void; draft: Draft; models: Models; formats: Format[];
  reset(): Promise<void>; onStatus(message: string, error?: boolean): void;
}) {
  const [format, setFormat] = useState<Format>('yml');
  const [promptFormat, setPromptFormat] = useState<Format>('toon');
  const [compact, setCompact] = useState(false);
  const [zip, setZip] = useState(false);
  const [task, setTask] = useState('');
  const [result, setResult] = useState<ExportResult>();
  const [generated, setGenerated] = useState<PromptResult>();
  const choices = formats.map((value) => ({ value, label: value === 'yml' ? 'YAML' : value.toUpperCase() }));
  const compactEnabled = compactFormats.has(format);
  const compactOutput = compactEnabled && compact;
  const request = useMemo<ExportRequest | undefined>(() => opened === 'export'
    ? { yaml: draft.yaml, format, compact: compactOutput, zip } : undefined,
  [opened, draft.yaml, format, compactOutput, zip]);
  const preview = request && result?.request === request ? result : undefined;
  const filename = exportFilename(draft.name, zip ? 'zip' : format);

  useEffect(() => {
    if (!request) {
      setResult(undefined);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await convertConfig('builder.yml', request.yaml, {
          format: request.format, compact: String(request.compact), zip: String(request.zip),
        }, controller.signal);
        const file = await response.blob();
        if (!controller.signal.aborted) setResult({ request, file });
      } catch (issue) {
        if (!controller.signal.aborted) setResult({
          request, error: issue instanceof Error ? issue.message : 'Не удалось подготовить файл.',
        });
      }
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [request]);

  function exportFile() {
    if (!preview || !('file' in preview)) return;
    download(preview.file, filename);
    onStatus('Файл скачан');
    close();
  }

  const promptRequest = useMemo<PromptRequest | undefined>(() => opened === 'prompt'
    ? { task, yaml: draft.yaml, models, format: promptFormat } : undefined,
  [opened, task, draft.yaml, models, promptFormat]);
  const promptPreview = promptRequest && generated?.request === promptRequest ? generated : undefined;
  const prompt = promptPreview && 'prompt' in promptPreview ? promptPreview.prompt : '';

  useEffect(() => {
    if (!promptRequest) {
      setGenerated(undefined);
      return;
    }
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const { buildConfigPrompt } = await import('./ai-prompt');
        if (!active) return;
        const { task, yaml, models, format } = promptRequest;
        setGenerated({ request: promptRequest, prompt: buildConfigPrompt(task, yaml, models, format) });
      } catch (issue) {
        if (active) setGenerated({ request: promptRequest, error: issue instanceof Error ? issue.message : 'Не удалось подготовить промпт.' });
      }
    }, 140);
    return () => { active = false; clearTimeout(timer); };
  }, [promptRequest]);

  return <>
    <Modal opened={opened === 'export'} onClose={close} title="Экспорт конфигурации">
      <Stack>
        <Select label="Формат файла" data={choices} value={format} allowDeselect={false}
          onChange={(value) => { if (value) setFormat(value as Format); }} />
        <Checkbox label="Компактный формат" checked={compactOutput} disabled={!compactEnabled} onChange={(e) => setCompact(e.currentTarget.checked)} />
        <Checkbox label="Упаковать в ZIP" checked={zip} onChange={(e) => setZip(e.currentTarget.checked)} />
        <Group justify="space-between" gap="xs">
          <Text size="sm" fw={600} style={{ overflowWrap: 'anywhere' }}>{filename}</Text>
          <Group role="status" gap="xs">
            {!preview && <><Loader size="xs" /><Text size="sm" c="dimmed">Рассчитываем размер…</Text></>}
            {preview && 'file' in preview && <Text size="sm">
              {formatSize(preview.file.size)}{preview.file.size >= 1024 && ` (${preview.file.size.toLocaleString('ru-RU')} байт)`}
            </Text>}
          </Group>
        </Group>
        {preview && 'error' in preview && <Alert color="red">{preview.error}</Alert>}
        <Group justify="end"><Button disabled={!preview || !('file' in preview)} onClick={exportFile}
          leftSection={<IconDownload size={16} />}>Скачать</Button></Group>
      </Stack>
    </Modal>
    <Modal opened={opened === 'prompt'} onClose={close} title="Промпт для AI-агента" size="xl">
      <Stack>
        <Select label="Формат файла для AI" data={choices} value={promptFormat} allowDeselect={false}
          onChange={(value) => { if (value) setPromptFormat(value as Format); }} />
        <Textarea label="Что изменить в конфигурации?" value={task} maxLength={4000} onChange={(e) => setTask(e.currentTarget.value)} />
        {promptPreview && 'error' in promptPreview && <Alert color="red">{promptPreview.error}</Alert>}
        <Textarea label="Готовый промпт" readOnly value={prompt} placeholder={promptPreview ? undefined : 'Готовим промпт…'} minRows={9} autosize maxRows={14} />
        <CopyButton value={prompt}>{({ copied, copy }) => <Button onClick={copy} disabled={!prompt} leftSection={<IconCopy size={16} />}>
          {copied ? 'Скопировано' : 'Скопировать промпт'}
        </Button>}</CopyButton>
      </Stack>
    </Modal>
    <Modal opened={opened === 'reset'} onClose={close} title="Сбросить настройки редактора?">
      <Stack>
        <p>Текущая конфигурация и локальный черновик будут удалены.</p>
        <Group justify="end">
          <Button variant="default" onClick={close}>Отмена</Button>
          <Button color="red" onClick={() => { void reset(); close(); }}>Сбросить</Button>
        </Group>
      </Stack>
    </Modal>
  </>;
}
