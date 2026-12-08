import type { Operation } from '../contracts/operation.interface.js';
import { PlanError } from '../errors/plan-error.js';

export function orderOperations(operations: readonly Operation[]): readonly Operation[] {
  const byId = new Map(operations.map((operation) => [operation.id, operation]));
  if (byId.size !== operations.length) throw new PlanError('План содержит повторяющиеся этапы.');
  const active = new Set<string>();
  const ordered = new Set<Operation>();
  const visit = (operation: Operation) => {
    if (ordered.has(operation)) return;
    if (active.has(operation.id)) throw new PlanError(`Циклическая зависимость этапа «${operation.label}».`);
    active.add(operation.id);
    for (const id of operation.dependsOn) {
      const dependency = byId.get(id);
      if (!dependency) throw new PlanError(`Не найден этап «${id}» для «${operation.label}».`);
      visit(dependency);
    }
    active.delete(operation.id);
    ordered.add(operation);
  };
  for (const operation of operations) visit(operation);
  return [...ordered];
}
