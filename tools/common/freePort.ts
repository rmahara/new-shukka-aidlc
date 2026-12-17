import { createServer } from 'node:net';

/**
 * 空いているポートを探す。新システムの PORT は 0 を受け付けないので、ここで探して閉じ、その番号を渡す。
 * 番号は、待ち受けの address() が返す数のまま扱う（文字からの変換はしない。N6）。
 */
export function findFreePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.unref();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        server.close(() => reject(new Error('port')));
        return;
      }
      const { port } = address;
      server.close(() => resolvePort(port));
    });
  });
}
