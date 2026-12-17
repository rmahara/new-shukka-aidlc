/** 権限。admin が administrator、user が general（entities.md の User）。 */
export const ROLES = ['administrator', 'general'] as const;
export type Role = (typeof ROLES)[number];

/** 画面が「自分の情報」（GET /api/auth/me）で受け取る値（BR2.3）。 */
export interface MeResponse {
  readonly userName: string;
  readonly role: Role;
}
