import { materializeConfig } from '../../configuration/config.normalizer.js';
import { parseConfig } from '../../configuration/config.parser.js';
import { downloadConfigAttachments } from '../../configuration/config.loader.js';
import type { ConfigAttachments } from '../../configuration/config.loader.js';

export function validateSource(source: string, markdown: ReadonlyMap<string, string>) {
  return materializeConfig(parseConfig(source), markdown);
}

export function validateAttachments(attachments: ConfigAttachments) {
  return downloadConfigAttachments(attachments);
}
