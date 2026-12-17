import { runReconcileCli } from './run.ts';

process.exitCode = await runReconcileCli(process.argv.slice(2), process.env);
