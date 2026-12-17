import { z } from 'zod';
import { ROLES } from '../../shared/auth.ts';
import { ERROR_KINDS } from '../../shared/result.ts';

const detailsSchema = z.record(z.string(), z.unknown());

export const resultErrorSchema = z.object({
  kind: z.enum(ERROR_KINDS),
  field: z.string(),
  message: z.string(),
  details: detailsSchema,
});

export const resultWarningSchema = z.object({
  kind: z.string(),
  field: z.string(),
  message: z.string(),
  details: detailsSchema,
});

/** C0 の Result の応答の形。value の形は操作ごとに渡す。 */
export function resultOf<T extends z.ZodType>(value: T) {
  return z.object({
    ok: z.boolean(),
    value: value.nullable(),
    errors: z.array(resultErrorSchema),
    warnings: z.array(resultWarningSchema),
  });
}

export const failureResultSchema = resultOf(z.null());
export const meValueSchema = z.object({ userName: z.string(), role: z.enum(ROLES) });
