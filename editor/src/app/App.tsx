import {
  ActionIcon, Alert, Anchor, AppShell, Burger, Button, FileButton, Group, Loader, NavLink, Progress, SegmentedControl,
  Select, Stack, Text, Textarea, Title, Tooltip,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import {
  IconBook, IconBrandDiscord, IconCheck, IconDownload, IconFolderOpen, IconLink, IconPlus, IconSparkles, IconTrash,
} from '@tabler/icons-react';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { isMap, parseDocument } from 'yaml';
import { configFileExtensions } from '../../../src/shared/constants/config-formats';
import { formatSize } from '../shared/format-size';
import type { Draft, Format, Mode, Models, Sections } from '../core/types';
import { listSections } from '../modules/configuration/sections';
import { startValue } from '../modules/configuration/schema';
import { ResourceEditor } from '../modules/configuration/ResourceEditor';
import { convertConfig, fetchSchema, validateSource } from '../infrastructure/api';
import { Dialogs } from '../modules/workspace/Dialogs';
import { blankDraft, useDraft } from '../modules/workspace/useDraft';

const CarlEditor = lazy(async () => ({ default: (await import('../modules/carl-bot/CarlEditor')).CarlEditor }));

const bytes = new TextEncoder();
const acceptedFiles = configFileExtensions.map((value) => `.${value}`).join(',');

export function App() {
  const { draft, ready, info, update, reset } = useDraft();
  const [models, setModels] = useState<Models>();
  const [sections, setSections] = useState<Sections>([]);
  const [formats, setFormats] = useState<Format[]>(['yml']);
  const [limit, setLimit] = useState(8 * 1024 * 1024);
  const [active, setActive] = useState('guild');
  const [panel, setPanel] = useState<'export' | 'prompt' | 'reset'>();
  const [status, setStatus] = useState({ message: 'Готов к редактированию', error: false });
  const [busy, setBusy] = useState(false);
  const [menuOpened, menu] = useDisclosure(false);
  const revision = useRef(0);
  const resetFile = useRef<() => void>(null);
  const resetIdFile = useRef<() => void>(null);
  const validation = useRef<AbortController | undefined>(undefined);

  const report = useCallback((message: string, error = false) => setStatus({ message, error }), []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchSchema(controller.signal).then((spec) => {
      if (controller.signal.aborted) return;
      const next = spec.components.schemas;
      setModels(next);
      setSections(listSections(next.Config.properties ?? {}));
      setFormats(spec['x-editor-formats']);
      setLimit(spec['x-editor-file-limit']);
    }).catch(() => { if (!controller.signal.aborted) report('Не удалось загрузить схему или формы редактора.', true); });
    return () => { controller.abort(); validation.current?.abort(); };
  }, [report]);

  function change(next: Draft, message = 'Есть изменения') {
    revision.current++;
    validation.current?.abort();
    validation.current = undefined;
    setBusy(false);
    update(next);
    report(message);
  }

  function switchMode(mode: Mode) {
    if (mode === 'visual') {
      const doc = parseDocument(draft.yaml);
      if (doc.errors.length || !isMap(doc.contents)) {
        report(doc.errors[0]?.message ?? 'YAML должен начинаться с объекта.', true);
        return;
      }
    }
    change({ ...draft, mode }, 'Режим редактора изменён');
  }

  function navigate(section: string) {
    if (draft.mode !== 'visual') switchMode('visual');
    setActive(section);
    menu.close();
  }

  async function importFile(file: File | null) {
    if (!file) return;
    resetFile.current?.();
    if (file.size > limit) { report(`Размер файла превышает ${formatSize(limit)}.`, true); return; }
    const current = ++revision.current;
    try {
      const yaml = /\.ya?ml$/i.test(file.name)
        ? new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
        : await (await convertConfig(file.name, file)).text();
      if (current !== revision.current) return;
      const parsed = parseDocument(yaml);
      const mode = parsed.errors.length || !isMap(parsed.contents) ? 'yaml' : draft.mode;
      change({ yaml, name: file.name, mode }, 'Файл открыт');
    } catch (error) {
      if (current === revision.current) report(error instanceof Error ? error.message : 'Не удалось прочитать файл.', true);
    }
  }

  async function importIds(file: File | null) {
    if (!file) return;
    resetIdFile.current?.();
    if (!/\.toon$/i.test(file.name)) { report('Выберите TOON-файл из команды /builder ids.', true); return; }
    if (file.size > limit) { report(`Размер файла превышает ${formatSize(limit)}.`, true); return; }
    const current = ++revision.current;
    try {
      const [{ fillResourceIds }, source] = await Promise.all([
        import('../../../src/modules/configuration/migrations/fill-resource-ids'),
        file.arrayBuffer().then((data) => new TextDecoder('utf-8', { fatal: true }).decode(data)),
      ]);
      if (current !== revision.current) return;
      const { yaml, stats } = fillResourceIds(draft.yaml, source);
      const message = `Подставлено ID: ${stats.assigned} · уже задано: ${stats.existing} · нет совпадения: ${stats.missing} · неоднозначно: ${stats.ambiguous} · защищено: ${stats.protected}.`;
      if (stats.assigned) change({ ...draft, yaml }, message);
      else report(message);
    } catch (error) {
      if (current === revision.current) report(error instanceof Error ? error.message : 'Не удалось подставить ID.', true);
    }
  }

  function addSection(key: string) {
    const schema = models?.Config?.properties?.[key];
    if (!models || !schema) return;
    try {
      const doc = parseDocument(draft.yaml);
      if (doc.errors.length || !isMap(doc.contents)) throw new Error('Сначала исправьте YAML.');
      if (doc.has(key)) { report('Раздел уже есть в конфигурации'); return; }
      doc.set(key, startValue(models, schema));
      change({ ...draft, yaml: doc.toString({ lineWidth: 0 }) }, 'Раздел добавлен');
    } catch (error) {
      report(error instanceof Error ? error.message : 'Не удалось добавить раздел.', true);
    }
  }

  async function validate() {
    validation.current?.abort();
    const controller = new AbortController();
    validation.current = controller;
    setBusy(true);
    try {
      await validateSource(draft.yaml, controller.signal);
      if (!controller.signal.aborted) report('Конфигурация корректна');
    } catch (error) {
      if (!controller.signal.aborted) report(error instanceof Error ? error.message : 'Не удалось проверить конфигурацию.', true);
    } finally { if (validation.current === controller) setBusy(false); }
  }

  const size = bytes.encode(draft.yaml).byteLength;
  const visual = draft.mode === 'visual' && models;
  const options = sections.map(([group, entries]) => ({ group, items: entries.map(([value, label]) => ({ value, label })) }));
  return <AppShell padding={{ base: 'xs', sm: 'md' }} header={{ height: { base: 104, sm: 64 } }}
    navbar={{ width: 252, breakpoint: 'sm', collapsed: { mobile: !menuOpened } }}>
    <AppShell.Header className="builder-header">
      <Group className="builder-toolbar" justify="space-between" px="md" py="xs">
        <Group gap="xs" wrap="nowrap">
          <Burger opened={menuOpened} onClick={menu.toggle} hiddenFrom="sm" size="sm" aria-label="Разделы редактора" />
          <IconBrandDiscord size={28} color="var(--mantine-color-indigo-4)" />
          <Title order={1} size="h3">Discord Builder</Title>
        </Group>
        <Group gap="xs">
          <Tooltip label="Новый файл"><ActionIcon aria-label="Новый файл" variant="subtle" disabled={!ready}
            onClick={() => change(blankDraft, 'Новый файл')}><IconPlus size={19} /></ActionIcon></Tooltip>
          <Tooltip label="Сбросить черновик"><ActionIcon aria-label="Сбросить черновик" variant="subtle" disabled={!ready}
            onClick={() => setPanel('reset')}><IconTrash size={18} /></ActionIcon></Tooltip>
          <FileButton resetRef={resetFile} onChange={importFile} accept={acceptedFiles}>
            {(props) => <Button {...props} id="open" variant="default" size="compact-sm" disabled={!ready}
              leftSection={<IconFolderOpen size={16} />}>Открыть файл</Button>}
          </FileButton>
          <Button id="ai-prompt" size="compact-sm" variant="subtle" disabled={!models || !ready}
            onClick={() => setPanel('prompt')} leftSection={<IconSparkles size={16} />}>Промпт для AI</Button>
          <Button id="download" size="compact-sm" disabled={!ready} onClick={() => setPanel('export')}
            leftSection={<IconDownload size={16} />}>Экспорт</Button>
        </Group>
      </Group>
    </AppShell.Header>
    <AppShell.Navbar p="xs">
      <AppShell.Section grow className="builder-navigation" component="nav" aria-label="Разделы настройки">
        {sections.map(([title, entries]) => <Stack key={title} gap={2} mb="sm">
          <Text px="xs" size="xs" c="dimmed" fw={700}>{title}</Text>
          {entries.map(([key, label, Icon]) => <NavLink key={key} component="button" type="button" data-section={key}
            active={key === active && !!visual} label={label} leftSection={<Icon size={18} aria-hidden />} onClick={() => navigate(key)} />)}
        </Stack>)}
      </AppShell.Section>
      <Anchor href="/reference#models/config" target="_blank" rel="noopener noreferrer" size="sm" px="xs">
        <Group gap="xs"><IconBook size={16} /> Справочник Scalar</Group>
      </Anchor>
    </AppShell.Navbar>
    <AppShell.Main>
      <Stack gap="sm" className="builder-content">
        <Group justify="space-between">
          <Group gap="sm">
            <SegmentedControl aria-label="Режим редактирования" value={visual ? 'visual' : 'yaml'}
              disabled={!models || !ready} onChange={(value) => switchMode(value as Mode)}
              data={[{ label: 'Форма', value: 'visual' }, { label: 'YAML', value: 'yaml' }]} />
            <Text size="sm" c="dimmed">{draft.name}</Text>
          </Group>
          <Group gap="xs">
            <FileButton resetRef={resetIdFile} onChange={importIds} accept=".toon">
              {(props) => <Button {...props} variant="default" disabled={!ready} leftSection={<IconLink size={17} />}
                title="Выберите TOON-файл из команды /builder ids">Подставить ID</Button>}
            </FileButton>
            <Button id="validate" loading={busy} disabled={!ready} variant="light" onClick={validate}
              leftSection={<IconCheck size={17} />}>Проверить</Button>
          </Group>
        </Group>
        <Select hiddenFrom="sm" aria-label="Раздел редактора" value={active} data={options} allowDeselect={false}
          searchable onChange={(value) => { if (value) navigate(value); }} />
        <Group justify="space-between" gap="xs">
          <Text id="status" role="status" c={status.error ? 'red.4' : 'dimmed'} size="sm" style={{ whiteSpace: 'pre-wrap' }}>{status.message}</Text>
          <Group gap="xs">
            {info && <Text size="xs" c="dimmed">{info}</Text>}
            <Progress w={75} size="xs" color={size > limit ? 'red' : 'indigo'}
              value={Math.min(100, size / limit * 100)} aria-label="Доля лимита конфигурации" />
            <Text size="xs" c="dimmed">{formatSize(size)} / {formatSize(limit)}</Text>
          </Group>
        </Group>
        {!ready && <Alert variant="light">Загружаем черновик</Alert>}
        {ready && (visual
          ? active === 'carl-bot'
            ? <Suspense fallback={<Loader aria-label="Загружаем Carl-bot" />}>
                <CarlEditor yaml={draft.yaml} models={models} onChange={(yaml) => change({ ...draft, yaml })} onError={(message) => report(message, true)} />
              </Suspense>
            : <ResourceEditor key={active} yaml={draft.yaml} models={models} section={active}
                onChange={(yaml) => change({ ...draft, yaml })} onError={(message) => report(message, true)} />
          : <Stack>
            {models && <Select placeholder="Добавить раздел" aria-label="Добавить раздел" searchable value={null}
              data={Object.keys(models.Config.properties ?? {}).filter((key) => !['version', 'migrations', 'origin'].includes(key))}
              onChange={(key) => { if (key) void addSection(key); }} />}
            <Textarea id="source" aria-label="Конфигурация YAML" className="builder-source" autosize minRows={22} maxRows={48}
              value={draft.yaml} spellCheck={false} onChange={(e) => change({ ...draft, yaml: e.currentTarget.value })} />
          </Stack>)}
      </Stack>
    </AppShell.Main>
    <Dialogs opened={panel} close={() => setPanel(undefined)} formats={formats} draft={draft} models={models ?? {}}
      reset={async () => { revision.current++; validation.current?.abort(); setBusy(false); await reset(); report('Черновик сброшен'); }} onStatus={report} />
  </AppShell>;
}
