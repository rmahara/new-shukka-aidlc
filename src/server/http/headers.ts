import type { FastifyInstance } from 'fastify';

export const CONTENT_SECURITY_POLICY =
  "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'";

function isApiUrl(url: string): boolean {
  return /^\/api(\/|\?|$)/.test(url);
}

/**
 * 応答の安全の見出し（NFR8.10・NFR8.11）。
 * すべての応答に nosniff・X-Frame-Options・CSP。API の応答には no-store も付ける。
 * 画面のファイルのキャッシュの見出しは、画面の配信（spa.ts）が決める。
 */
export function registerSecurityHeaders(app: FastifyInstance): void {
  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Content-Security-Policy', CONTENT_SECURITY_POLICY);
    if (isApiUrl(request.url)) {
      reply.header('Cache-Control', 'no-store');
    }
    return payload;
  });
}
