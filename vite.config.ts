import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 画面は src/web を根にしてビルドし、dist/web へ出す。Fastify が dist/web を配る。
// 開発のときは Vite の開発サーバーが画面を配り、/api を Fastify へ渡す（プロキシ）。
export default defineConfig({
  root: 'src/web',
  plugins: [react()],
  build: {
    outDir: '../../dist/web',
    emptyOutDir: true,
    manifest: true,
  },
  server: {
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:3000' },
  },
});
