import fastifySwagger from '@fastify/swagger';
import type { FastifyInstance } from 'fastify';
import { jsonSchemaTransform } from 'fastify-type-provider-zod';

/** 操作のスキーマ（Zod）から OpenAPI を作る（T6）。ルートを登録する前に呼ぶ。 */
export async function registerOpenApi(app: FastifyInstance): Promise<void> {
  await app.register(fastifySwagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: '出荷処理 Web システムの操作（ブラウザとアプリの間）',
        version: '1.0',
      },
    },
    transform: jsonSchemaTransform,
  });
}

/** 生成した OpenAPI（app.ready() のあとに呼ぶ）。 */
export function generatedOpenApi(app: FastifyInstance): Record<string, unknown> {
  return app.swagger() as unknown as Record<string, unknown>;
}
