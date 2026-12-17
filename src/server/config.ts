import { z } from 'zod';
import { defaultAllowedOrigins } from './http/origin.ts';

export const LOG_LEVELS = ['info', 'warn', 'error', 'silent'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export interface AppConfig {
  readonly port: number;
  readonly host: string;
  readonly logLevel: LogLevel;
  readonly dbPath: string;
  readonly allowedOrigins: readonly string[];
  readonly adminPassword: string | undefined;
  readonly userPassword: string | undefined;
}

/** 設定の誤り。メッセージには、環境変数の名前だけを入れ、値は入れない（NFR7.5）。 */
export class ConfigError extends Error {
  readonly names: readonly string[];

  constructor(names: readonly string[]) {
    super(`設定が正しくありません: ${names.join(', ')}`);
    this.name = 'ConfigError';
    this.names = names;
  }
}

/** 空文字は未設定と同じに扱う。 */
const optionalText = z
  .string()
  .optional()
  .transform((v) => (v === undefined || v === '' ? undefined : v));

const envSchema = z.object({
  PORT: optionalText
    .transform((v) => v ?? '3000')
    .pipe(z.string().regex(/^\d+$/))
    .transform(Number)
    .pipe(z.number().int().min(1).max(65535)),
  HOST: optionalText.transform((v) => v ?? '127.0.0.1'),
  LOG_LEVEL: optionalText.transform((v) => v ?? 'info').pipe(z.enum(LOG_LEVELS)),
  DB_PATH: optionalText.transform((v) => v ?? 'data/shukka.db'),
  ALLOWED_ORIGINS: optionalText,
  ADMIN_PASSWORD: optionalText,
  USER_PASSWORD: optionalText,
});

function parseOrigins(raw: string | undefined, port: number): readonly string[] {
  if (raw === undefined) return defaultAllowedOrigins(port);
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '');
}

/**
 * 環境変数を読み、検査する。既定の待ち受けは自分の PC のアドレスだけ（NFR8.9）。
 * 誤りがあれば、名前だけを知らせる ConfigError で止める。
 */
export function loadConfig(env: Readonly<Record<string, string | undefined>>): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const names = new Set(parsed.error.issues.map((issue) => String(issue.path[0] ?? 'unknown')));
    throw new ConfigError([...names]);
  }
  const v = parsed.data;
  return {
    port: v.PORT,
    host: v.HOST,
    logLevel: v.LOG_LEVEL,
    dbPath: v.DB_PATH,
    allowedOrigins: parseOrigins(v.ALLOWED_ORIGINS, v.PORT),
    adminPassword: v.ADMIN_PASSWORD,
    userPassword: v.USER_PASSWORD,
  };
}
