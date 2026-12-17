import { runImportCli } from './run.ts';

// 入口。引数の受け取りと、終了コードの設定だけ（判断は run.ts）。
process.exitCode = runImportCli(process.argv.slice(2), process.env);
