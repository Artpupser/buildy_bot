import { Button, Checkbox, CopyButton, NumberInput, Select, Stack, TextInput } from '@mantine/core';
import { IconCopy } from '@tabler/icons-react';
import { carlFields } from '../../../../src/modules/resources/features/carl-catalog';
import type { CarlModule } from '../../../../src/modules/resources/features/carl-catalog';

type OptionValue = string | number | boolean;
type Options = Record<string, OptionValue>;

export function CarlModuleFields({ module, options = {}, onChange }: {
  module: CarlModule; options?: Options; onChange(value: Options | undefined): void;
}) {
  const fields = carlFields[module];
  function write(key: string, value: OptionValue | undefined) {
    const next = { ...options };
    if (value === undefined || value === '') delete next[key];
    else next[key] = value;
    onChange(Object.keys(next).length ? next : undefined);
  }

  const summary = fields.flatMap(({ key, label }) => {
    const value = options[key];
    if (value === undefined) return [];
    return [`${label}: ${typeof value === 'boolean' ? value ? 'Да' : 'Нет' : value}`];
  }).join('\n');

  return <Stack gap="sm">
    {fields.map((field) => {
      const current = options[field.key];
      switch (field.type) {
        case 'choice': return <Select key={field.key} label={field.label} data={[...field.values]} clearable
          value={typeof current === 'string' ? current : null} onChange={(value) => write(field.key, value ?? undefined)} />;
        case 'number': return <NumberInput key={field.key} label={field.label} min={field.min} max={field.max} allowDecimal={false}
          value={typeof current === 'number' ? current : ''} onChange={(value) => write(field.key, typeof value === 'number' ? value : undefined)} />;
        case 'boolean': return <Checkbox key={field.key} label={field.label} checked={current === true}
          onChange={(event) => write(field.key, event.currentTarget.checked)} />;
        case 'text': return <TextInput key={field.key} label={field.label} maxLength={2000}
          value={typeof current === 'string' ? current : ''} onChange={(event) => write(field.key, event.currentTarget.value)} />;
      }
      return null;
    })}
    {summary && <CopyButton value={summary}>{({ copy, copied }) =>
      <Button variant="light" size="xs" w="fit-content" leftSection={<IconCopy size={14} />} onClick={copy}>
        {copied ? 'Скопировано' : 'Скопировать значения полей'}
      </Button>}</CopyButton>}
  </Stack>;
}
