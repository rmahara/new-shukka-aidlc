import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// カバレッジ付きの全体実行は負荷が高く、既定の 1 秒では画面の描画待ちが間に合わないことがある。
// 待ちの上限だけを広げる（見ている内容は変えない）。
configure({ asyncUtilTimeout: 5000 });

afterEach(() => {
  cleanup();
});
