import type { ApplyProgress } from '../types/apply-progress.js';
import { buildPlan } from './planner.js';
import { reconcile } from './reconciler.js';
import type { Reconciliation } from './reconciler.js';

export class BuilderEngine {
  plan<TResult>(reconciliation: Reconciliation<TResult>) {
    return buildPlan(reconciliation.operations);
  }

  apply<TResult>(reconciliation: Reconciliation<TResult>, progress: ApplyProgress) {
    return reconcile(reconciliation, this.plan(reconciliation), progress);
  }
}
