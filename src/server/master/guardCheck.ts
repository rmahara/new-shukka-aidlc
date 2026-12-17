import type { Logger } from 'pino';
import { GUARD_TARGET_KINDS } from './deletionGuard.ts';
import type { DeletionGuardPort, GuardTargetKind } from './deletionGuard.ts';

/** 種類ごとの、期待する登録者（C7 の registered_by）。Contract・Mix は u4、Bin は u4 と u6。 */
export const EXPECTED_REGISTRANTS: Readonly<Record<GuardTargetKind, readonly string[]>> = {
  Contract: ['u4'],
  Mix: ['u4'],
  Bin: ['u4', 'u6'],
};

/**
 * アプリに組み込まれたユニットの一覧（コードの定数）。u4・u6 は、そのユニットを作るときに、ここへ加える。
 * それまでは、期待する登録者に入らず、起動は失敗しない（BR16.3）。
 */
export const BUILT_IN_UNITS: readonly string[] = [];

export class GuardCheckError extends Error {
  readonly missing: readonly string[];

  constructor(missing: readonly string[]) {
    super(`削除の見張りの登録が足りません: ${missing.join(', ')}`);
    this.name = 'GuardCheckError';
    this.missing = missing;
  }
}

export interface GuardCheckResult {
  readonly kinds: Readonly<Record<GuardTargetKind, readonly string[]>>;
  readonly missing: readonly string[];
}

/**
 * 起動の手順の最後で、見張りの登録がすべて揃っていることを確かめる（BR16.3・NFR7.16・NFR8.34）。
 * 期待する登録者のうち、組み込まれたユニットに入っているものが登録されていなければ、足りない登録の
 * 名前（`u4:Mix` の形）を記録に出し、GuardCheckError で起動を止める。
 */
export function verifyGuardRegistrations(
  port: DeletionGuardPort,
  logger: Logger,
  builtInUnits: readonly string[] = BUILT_IN_UNITS,
  expected: Readonly<Record<GuardTargetKind, readonly string[]>> = EXPECTED_REGISTRANTS,
): GuardCheckResult {
  const registered = port.registrants();
  const missing = GUARD_TARGET_KINDS.flatMap((kind) =>
    expected[kind]
      .filter((unit) => builtInUnits.includes(unit) && !registered[kind].includes(unit))
      .map((unit) => `${unit}:${kind}`),
  );
  const fields = { event: 'guard-check', kinds: registered, missing };
  if (missing.length > 0) {
    logger.error(fields, 'guard-check');
    throw new GuardCheckError(missing);
  }
  logger.info(fields, 'guard-check');
  return { kinds: registered, missing };
}
