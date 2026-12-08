import type { Operation } from '../contracts/operation.interface.js';
import type { ApplyProgress } from '../types/apply-progress.js';
import { executePlan } from './executor.js';
import type { buildPlan } from './planner.js';

export interface Reconciliation<TResult> {
  readonly operations: readonly Operation[];
  result(): TResult;
}

export async function reconcile<TResult>(
  reconciliation: Reconciliation<TResult>,
  plan: ReturnType<typeof buildPlan>,
  progress: ApplyProgress,
): Promise<TResult> {
  await executePlan(plan, progress);
  return reconciliation.result();
}
