import type { Models, Schema, Sections } from '../core/types';

type Form = {
  navigate(section: string): void;
  load(yaml: string, models: Models): void;
  serialize(): string | undefined;
};

type FormOptions = {
  content: HTMLElement;
  onChange(): void;
  onError(message: string): void;
  onNavigate(section: string): void;
};

type Legacy = {
  createForm(options: FormOptions): Form;
  starter(models: Models, schema: Schema): unknown;
  listSections(properties: Record<string, Schema>): Sections;
  renderDiscordPreview(target: HTMLElement, text: string): void;
};

let modules: Promise<Legacy> | undefined;
const load = (url: string) => import(/* @vite-ignore */ url);

export function loadLegacyEditor() {
  modules ??= Promise.all([load('/form.js'), load('/form-layout.js'), load('/discord-preview.js'), load('/form-schema.js')])
    .then(([form, layout, preview, formSchema]) => ({
      starter: (models: Models, schema: Schema) => formSchema.createSchema(models).starter(schema, { exampleRecords: true }),
      createForm: form.createForm, listSections: layout.listSections, renderDiscordPreview: preview.renderDiscordPreview,
    })).catch((error: unknown) => { modules = undefined; throw error; });
  return modules;
}

export type { Form };
