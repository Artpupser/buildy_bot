export type Schema = {
  type?: string;
  description?: string;
  properties?: Record<string, Schema>;
  additionalProperties?: Schema;
};

export type Models = Record<string, Schema>;
export type Entry = readonly [key: string, label: string, icon: string];
export type Sections = readonly (readonly [string, readonly Entry[]])[];
export type Format = 'yml' | 'json' | 'toml';
export type Mode = 'yaml' | 'visual';
export type Draft = { yaml: string; name: string; mode: Mode };
