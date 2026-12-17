import pino from 'pino';
import type { DestinationStream, Logger } from 'pino';
import type { LogLevel } from './config.ts';

/** 秘密を伏せる項目（NFR8.17）。要求の本文・Cookie・認可の見出し・パスワード・Session の識別子。 */
export const REDACT_PATHS: readonly string[] = [
  'req.headers.cookie',
  'req.headers.authorization',
  'res.headers["set-cookie"]',
  'req.body',
  'body',
  'password',
  'passwordHash',
  'sessionId',
  '*.password',
  '*.passwordHash',
  '*.sessionId',
  'err.config',
  // u3（マスタ・設定）の項目の名前（NFR8.33）。値は記録しない作りだが、念のため伏せる。
  ...[
    'contractorName',
    'siteName',
    'siteAddress',
    'phone',
    'remarks',
    'companyName',
    'factoryName',
    'mixName',
    'materialName',
    // u4（出荷予定）の項目の名前（NFR8.39）。
    'plannedQuantity',
    'contractCode',
    'mixNumber',
    'instructionValue',
    // u5（出荷実績）の項目の名前（NFR8.47）。契約コード・配合番号は、u4 が足した名前が効く。
    'vehicleNumber',
    'quantity',
    'departureTime',
    // u6（動荷重）の項目の名前（NFR8.55）。`lines`（明細の配列）は、配列ごと伏せる。
    'settingValue',
    'measuredValue',
    'surfaceWaterRate',
    'batchVolume',
    'weighTime',
    'lines',
    // u7（帳票）の項目の名前（NFR8.63）。帳票の中身 7 つと、合否判定基準 6 つ。
    'addressee',
    'companyFactoryName',
    'valueText',
    'cells',
    'rows',
    'header',
    'mixTable',
    'cementThreshold',
    'admixtureThreshold',
    'waterThreshold',
    'fineAggregateThreshold',
    'coarseAggregateThreshold',
    'chemicalThreshold',
  ].flatMap((name) => [name, `*.${name}`]),
];

/**
 * 構造化ログ（1 行 1 件の JSON）。出力先は stdout だけ（stderr には書かない。NFR8.15）。
 * destination はテストで取り出すためだけに差し替える。
 */
export function createLogger(level: LogLevel, destination?: DestinationStream): Logger {
  return pino(
    {
      level,
      timestamp: pino.stdTimeFunctions.isoTime,
      redact: { paths: [...REDACT_PATHS], censor: '[REDACTED]' },
    },
    destination ?? pino.destination({ dest: 1, sync: true }),
  );
}
