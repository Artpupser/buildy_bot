import { Button, Checkbox, CopyButton, Group, Modal, Select, Stack, Textarea } from '@mantine/core';
import { IconCopy, IconDownload } from '@tabler/icons-react';
import { useState } from 'react';
import type { Draft, Format, Models } from '../../core/types';
import { convertConfig } from '../../infrastructure/api';
import { download } from '../../shared/download';
import { buildConfigPrompt } from './ai-prompt';

type State = 'export' | 'prompt' | 'reset' | undefined;

export function Dialogs({ opened, close, draft, models, formats, reset, onStatus }: {
  opened: State; close(): void; draft: Draft; models: Models; formats: Format[];
  reset(): Promise<void>; onStatus(message: string, error?: boolean): void;
}) {
  const [format, setFormat] = useState<Format>('yml');
  const [promptFormat, setPromptFormat] = useState<Format>('yml');
  const [compact, setCompact] = useState(false);
  const [zip, setZip] = useState(false);
  const [task, setTask] = useState('');
  const [busy, setBusy] = useState(false);
  const choices = formats.map((value) => ({ value, label: value === 'yml' ? 'YAML' : value.toUpperCase() }));

  async function exportFile() {
    setBusy(true);
    try {
      const response = await convertConfig('builder.yml', draft.yaml, { format, compact: String(compact && format !== 'toml'), zip: String(zip) });
      download(await response.blob(), `${draft.name.replace(/\.(?:ya?ml|json|toml|zip)$/i, '')}.${zip ? 'zip' : format}`);
      onStatus('Файл скачан');
      close();
    } catch (error) {
      onStatus(error instanceof Error ? error.message : 'Не удалось экспортировать файл.', true);
      close();
    } finally { setBusy(false); }
  }

  const prompt = opened === 'prompt' ? buildConfigPrompt(task, draft.yaml, models, promptFormat) : '';

  return <>
    <Modal opened={opened === 'export'} onClose={close} title="Экспорт конфигурации">
      <Stack>
        <Select label="Формат файла" data={choices} value={format} allowDeselect={false}
          onChange={(value) => { if (value) setFormat(value as Format); }} />
        <Checkbox label="Компактный формат" checked={compact} disabled={format === 'toml'} onChange={(e) => setCompact(e.currentTarget.checked)} />
        <Checkbox label="Упаковать в ZIP" checked={zip} onChange={(e) => setZip(e.currentTarget.checked)} />
        <Group justify="end"><Button loading={busy} onClick={exportFile} leftSection={<IconDownload size={16} />}>Скачать</Button></Group>
      </Stack>
    </Modal>
    <Modal opened={opened === 'prompt'} onClose={close} title="Промпт для AI-агента" size="xl">
      <Stack>
        <Select label="Формат файла для AI" data={choices} value={promptFormat} allowDeselect={false}
          onChange={(value) => { if (value) setPromptFormat(value as Format); }} />
        <Textarea label="Что изменить в конфигурации?" value={task} maxLength={4000} onChange={(e) => setTask(e.currentTarget.value)} />
        <Textarea label="Готовый промпт" readOnly value={prompt} minRows={9} autosize maxRows={14} />
        <CopyButton value={prompt}>{({ copied, copy }) => <Button onClick={copy} leftSection={<IconCopy size={16} />}>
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
