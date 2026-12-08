import type { ChannelConfig } from '../../configuration/schemas/config.schema.js';

export function categoriesFirst(entries: [string, ChannelConfig][]) {
  return entries.sort(([, left], [, right]) => Number(right.type === 'category') - Number(left.type === 'category'));
}
