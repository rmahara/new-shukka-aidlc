import { vi } from 'vitest';

export interface MockReply {
  readonly status?: number;
  readonly body: unknown;
}

export type MockHandler = (
  url: string,
  init: RequestInit | undefined,
) => MockReply | Promise<MockReply>;

/** fetch を差し替える（ブラウザの API は、必要な分だけ差し替える）。呼び出しの記録を返す。 */
export function mockFetch(handler: MockHandler): ReturnType<typeof vi.fn> {
  const fn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const reply = await handler(url, init);
    return new Response(JSON.stringify(reply.body), {
      status: reply.status ?? 200,
      headers: { 'content-type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

export const okBody = <T>(value: T): MockReply => ({
  status: 200,
  body: { ok: true, value, errors: [], warnings: [] },
});

export const failBody = (
  status: number,
  kind: string,
  message: string,
  details: Record<string, unknown> = {},
): MockReply => ({
  status,
  body: { ok: false, value: null, errors: [{ kind, field: '', message, details }], warnings: [] },
});

export const ME_ADMIN = { userName: 'admin', role: 'administrator' };
export const ME_USER = { userName: 'user', role: 'general' };
