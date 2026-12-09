import { ActionIcon, Button, ColorPicker, ColorSwatch, Group, Input, Popover } from '@mantine/core';
import { IconPalette, IconX } from '@tabler/icons-react';
import { useId } from 'react';

const swatches = ['#5865f2', '#3498db', '#1abc9c', '#2ecc71', '#f1c40f', '#e67e22', '#e74c3c', '#eb459e', '#9b59b6', '#99aab5'];

export function ColorField({ label, value, onChange, clearable = false }: {
  label: string;
  value?: string;
  onChange(value: string | undefined): void;
  clearable?: boolean;
}) {
  const id = useId();
  return <Input.Wrapper label={label} id={id} style={{ flex: 1 }}>
    <Group wrap="nowrap" gap="xs">
      <Popover trapFocus withArrow shadow="md" position="bottom-start">
        <Popover.Target>
          <Button id={id} variant="default" aria-label={label} leftSection={value
            ? <ColorSwatch color={value} size={18} />
            : <IconPalette size={18} aria-hidden />}>
            {value ?? 'Выбрать цвет'}
          </Button>
        </Popover.Target>
        <Popover.Dropdown aria-label={label}>
          <ColorPicker format="hex" value={value ?? '#5865f2'} swatches={swatches} swatchesPerRow={5}
            hueLabel="Оттенок" saturationLabel="Насыщенность и яркость" onChangeEnd={onChange} />
        </Popover.Dropdown>
      </Popover>
      {clearable && value && <ActionIcon size="lg" variant="default" aria-label={`Сбросить цвет · ${label}`}
        onClick={() => onChange(undefined)}><IconX size={16} /></ActionIcon>}
    </Group>
  </Input.Wrapper>;
}
