import { existsSync } from 'node:fs';
import { join } from 'node:path';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { fail } from '../../shared/result.ts';
import { NOT_FOUND_MESSAGE } from './errors.ts';

export const NO_CACHE = 'no-cache';
export const LONG_CACHE = 'public, max-age=31536000, immutable';

/**
 * 画面のファイル（Vite のビルドの出力）を配る（NFR8.6・NFR8.20）。
 * - index.html は no-cache。ハッシュ付きのファイル（assets/）は長い期限。
 * - `/api/` 以外で見つからない GET は、index.html を 200 で返す（画面側のルーターが扱う）。
 * 戻り値は、見つからない場所の処理に渡す fallback。
 */
export async function registerSpa(
  app: FastifyInstance,
  webRoot: string,
): Promise<(request: FastifyRequest, reply: FastifyReply) => Promise<FastifyReply>> {
  const hasIndex = existsSync(join(webRoot, 'index.html'));
  if (existsSync(webRoot)) {
    // 画面のファイルの配信は、誰でも取れる（データを含めない）。宣言のない /api/ の操作を
    // 既定で拒否する入口（pipeline.ts）から外すため、この登録の間に作られる経路を auth: none にする。
    let registering = true;
    app.addHook('onRoute', (route) => {
      if (registering) route.config = { ...route.config, auth: 'none' };
    });
    try {
      await app.register(fastifyStatic, {
        root: webRoot,
        index: ['index.html'],
        cacheControl: false,
        setHeaders: (res, filePath) => {
          const isHashedAsset = /[\\/]assets[\\/]/.test(filePath);
          res.header('Cache-Control', isHashedAsset ? LONG_CACHE : NO_CACHE);
        },
      });
    } finally {
      registering = false;
    }
  }
  return async (_request, reply) => {
    if (!hasIndex) {
      return reply.code(404).send(fail('not_found', NOT_FOUND_MESSAGE));
    }
    return reply.code(200).sendFile('index.html');
  };
}
