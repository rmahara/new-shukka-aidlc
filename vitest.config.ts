import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const TIMING_SENSITIVE = [
  'tests/u1/server/startup.test.ts',
  'tests/u1/server/performance.test.ts',
  'tests/u1/server/bundleSize.test.ts',
  'tests/u2/timing/**/*.test.ts',
  'tests/u3/timing/**/*.test.ts',
  'tests/u4/timing/**/*.test.ts',
  'tests/u5/timing/**/*.test.ts',
  'tests/u6/timing/**/*.test.ts',
  'tests/u7/timing/**/*.test.ts',
  'tests/u8/timing/**/*.test.ts',
];

// カバレッジは --coverage を付けたとき（npm run check）だけ測る。
// 行 80% の下限は、プロジェクト全体の下限で、通すために下げない。
export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}', 'tools/**/*.ts'],
      // 画面の起動の 1 行だけのファイルと、型だけのファイルは、測る対象にならない。
      // 開発用コマンドの入口（tools/**/main.ts）は薄く保ち、子プロセスのテストで確かめる。
      exclude: ['src/web/main.tsx', 'src/**/*.d.ts', 'tools/**/main.ts'],
      reporter: ['text-summary', 'text'],
      // 全体の下限（行 80%）に加えて、u2（src/calc/）単独の下限（NFR6.3）と、u3（マスタ）の下限（NFR6.4）。
      // どれも通すために下げない。
      thresholds: {
        lines: 80,
        'src/calc/**': { lines: 80 },
        'src/server/master/**': { lines: 80 },
        'src/web/master/**': { lines: 80 },
        'src/server/plan/**': { lines: 80 },
        'src/web/plan/**': { lines: 80 },
        'src/server/slip/**': { lines: 80 },
        'src/web/slip/**': { lines: 80 },
        'src/server/batch/**': { lines: 80 },
        'src/web/batch/**': { lines: 80 },
        'src/server/report/**': { lines: 80 },
        'src/web/report/**': { lines: 80 },
        'tools/**': { lines: 80 },
      },
    },
    projects: [
      {
        test: {
          name: 'server',
          environment: 'node',
          include: [
            'tests/u1/server/**/*.test.ts',
            'tests/u1/shared/**/*.test.ts',
            'tests/u2/**/*.test.ts',
            'tests/u3/server/**/*.test.ts',
            'tests/u4/server/**/*.test.ts',
            'tests/u5/server/**/*.test.ts',
            'tests/u6/server/**/*.test.ts',
            'tests/u7/server/**/*.test.ts',
          ],
          exclude: TIMING_SENSITIVE,
          testTimeout: 30000,
        },
      },
      {
        // u8（開発用の道具）。git・子プロセス・実サーバーの起動を使うので、並列の組が終わったあとに、
        // 1 つずつ走らせる（ほかのテストと CPU を取り合って、画面のテストの待ち時間を超えさせないため）。
        test: {
          name: 'tools',
          environment: 'node',
          include: [
            'tests/u8/import/**/*.test.ts',
            'tests/u8/reconcile/**/*.test.ts',
            'tests/u8/guards/**/*.test.ts',
          ],
          fileParallelism: false,
          sequence: { groupOrder: 2 },
          testTimeout: 120000,
          hookTimeout: 120000,
        },
      },
      {
        // 時間の目標（起動 5 秒・ログイン 1 秒・入口 10 ミリ秒）や、重いビルドを測るテスト。
        // 並べて走らせるほかのテストと CPU を取り合わないよう、並列の組が終わったあとに、1 つずつ走らせる。
        // 目標の値は下げていない。
        test: {
          name: 'timing',
          environment: 'node',
          include: TIMING_SENSITIVE,
          fileParallelism: false,
          sequence: { groupOrder: 1 },
          testTimeout: 60000,
        },
      },
      {
        plugins: [react()],
        test: {
          name: 'web',
          environment: 'jsdom',
          include: [
            'tests/u1/web/**/*.test.{ts,tsx}',
            'tests/u3/web/**/*.test.{ts,tsx}',
            'tests/u4/web/**/*.test.{ts,tsx}',
            'tests/u5/web/**/*.test.{ts,tsx}',
            'tests/u6/web/**/*.test.{ts,tsx}',
            'tests/u7/web/**/*.test.{ts,tsx}',
          ],
          setupFiles: ['tests/u1/web/setup.ts'],
          testTimeout: 60000,
        },
      },
    ],
  },
});
