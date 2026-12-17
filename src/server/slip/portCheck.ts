import type { Logger } from 'pino';
import { BUILT_IN_UNITS } from '../master/index.ts';
import type { SlipUsagePort } from './usagePort.ts';

/** 伝票の使用状況の口に、期待する登録者（BR43.3）。u6 を組み込むまでは、一覧に `u6` がなく、確認の対象に入らない。 */
export const SLIP_PORT_EXPECTED: readonly string[] = ['u6'];

export class SlipPortCheckError extends Error {
  readonly missing: readonly string[];

  constructor(missing: readonly string[]) {
    super(`伝票の使用状況の口の登録が足りません: ${missing.join(', ')}`);
    this.name = 'SlipPortCheckError';
    this.missing = missing;
  }
}

export interface SlipPortCheckResult {
  readonly registrants: readonly string[];
  readonly missing: readonly string[];
}

/**
 * 起動の手順の最後で、u5 の口の登録が揃っていることを確かめる（NFR7.31・NFR8.50）。
 * 期待する登録者のうち、組み込みの一覧にあるものが登録されていなければ、起動を止める。
 */
export function verifySlipPortRegistrations(
  port: SlipUsagePort,
  logger: Logger,
  builtInUnits: readonly string[] = BUILT_IN_UNITS,
  expected: readonly string[] = SLIP_PORT_EXPECTED,
): SlipPortCheckResult {
  const registrants = port.registrants();
  const missing = expected.filter((u) => builtInUnits.includes(u) && !registrants.includes(u));
  const fields = { event: 'slip-port-check', registrants, missing };
  if (missing.length > 0) {
    logger.error(fields, 'slip-port-check');
    throw new SlipPortCheckError(missing);
  }
  logger.info(fields, 'slip-port-check');
  return { registrants, missing };
}
