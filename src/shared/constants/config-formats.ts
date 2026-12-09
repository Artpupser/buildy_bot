export const configFormats = ['yml', 'json', 'toml', 'toon', 'kdl'] as const;
export type ConfigFormat = typeof configFormats[number];
export const configFileExtensions = [...configFormats, 'yaml', 'zip'] as const;

export const compactFormats = new Set<ConfigFormat>(['yml', 'json', 'kdl']);
