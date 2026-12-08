import type { ApplyProgress } from '../types/apply-progress.js';
import type { buildPlan } from './planner.js';

export async function executePlan(plan: ReturnType<typeof buildPlan>, progress: ApplyProgress) {
  progress.plan(plan.stages);
  for (const operation of plan.operations) {
    if (operation.reporting) await progress.run(operation.label, () => operation.run(), (reason) => reason || undefined);
    else await operation.run();
  }
}
