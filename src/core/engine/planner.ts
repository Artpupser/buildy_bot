import type { Operation } from '../contracts/operation.interface.js';
import { orderOperations } from './dependency-graph.js';

export function buildPlan(operations: readonly Operation[]) {
  const ordered = orderOperations(operations);
  return { operations: ordered, stages: ordered.filter((operation) => operation.reporting).map(({ label }) => label) };
}
