import type { Logger } from 'pino';
import { BUILT_IN_UNITS } from '../master/index.ts';
import type { PlanUsagePort } from './usagePort.ts';

/** 予定の使用状況の口に、期待する登録者（BR34.3）。u3 の EXPECTED_REGISTRANTS は、この口の登録者を持たない。 */
export const PLAN_PORT_EXPECTED: readonly string[] = ['u5'];

export class PlanPortCheckError extends Error {
  readonly missing: readonly string[];

  constructor(missing: readonly string[]) {
    super(`予定の使用状況の口の登録が足りません: ${missing.join(', ')}`);
    this.name = 'PlanPortCheckError';
    this.missing = missing;
  }
}

export interface PlanPortCheckResult {
  readonly registrants: readonly string[];
  readonly missing: readonly string[];
}

/**
 * 起動の手順の最後で、u4 の口の登録が揃っていることを確かめる（NFR7.24・NFR8.42）。
 * 期待する登録者のうち、組み込みの一覧にあるものが登録されていなければ、起動を止める。
 * u5 が組み込まれるまでは、確認の対象に入らない。
 */
export function verifyPlanPortRegistrations(
  port: PlanUsagePort,
  logger: Logger,
  builtInUnits: readonly string[] = BUILT_IN_UNITS,
  expected: readonly string[] = PLAN_PORT_EXPECTED,
): PlanPortCheckResult {
  const registrants = port.registrants();
  const missing = expected.filter((u) => builtInUnits.includes(u) && !registrants.includes(u));
  const fields = { event: 'plan-port-check', registrants, missing };
  if (missing.length > 0) {
    logger.error(fields, 'plan-port-check');
    throw new PlanPortCheckError(missing);
  }
  logger.info(fields, 'plan-port-check');
  return { registrants, missing };
}
