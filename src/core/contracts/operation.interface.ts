import type { ManualStage } from '../types/apply-progress.js';
import type { Resource } from './resource.interface.js';

export interface Operation extends Resource {
  readonly label: string;
  readonly dependsOn: readonly string[];
  readonly reporting: boolean;
  run(): Promise<string | ManualStage | void>;
}
