# Code Generation Plan Approval

AI-DLC writes this file when it asks you to approve the plan. To answer here
instead of in chat, write your answer after `[Answer]:` and tell me in chat when you are done.

## Plan Approval

Approve the code plan for u7-reporting?

- 修正（Loop-back 2。Build and Test の指摘）: AC2.4.2・AC2.4.4（納入書・単位量計量印字記録の会社名・工場名の印字）を確かめるテストがどのユニットにもないため、`tests/u7/` にテストだけを足す（Step 17〜20）。実装・既存テストの期待・目標は変えない。失敗したときは、実装を直さず、印字の不具合として報告する
- Builds: 帳票（単位量計量印字記録 S-5・納入書 S-5a）の、入力の検査・読み出し（u3〜u6 の口だけ。読み取りの取引の中）・列の割り当てと警告・行の組み立て（数値は u2 に頼む）・ページ分け（整数で比べる。`layout.fit` で旧システムの float32 の再現に切り替えられる）・2 つの GET（C8 の `/api/reports/*`。`printCriteri...
- Touches: 新規は `src/server/report/`、`src/web/report/`、`src/shared/report.ts`、`tests/u7/`。u1・u5 などへの追加は、`src/server/app.ts`・`src/server/main.ts`（`createReportModule`）、`src/server/logger.ts`（伏せる項目 13）、...
- Tests: 約 200 件（サーバー 約 150・画面 約 40・時間 約 10。ページ分け・丸め・純粋な部品・読み出し・API・画面と印刷の指定・禁止の規則・時間。Vitest）。全体で行 80% 以上を `npm run check` で確かめる
- テストの進め方は、チームの決まりの test-after（各層を先に実装し、そのあとで、その層のテストを書いて実行する）。確認のコマンドは `npm run check`。このユニットだけのテストは `npx vitest run tests/u7`（`unit-test-instructions.md`）。

Full plan: aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/code-generation/code-generation-plan.md
Test instructions: aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/code-generation/unit-test-instructions.md

[Approval Fingerprint]: sha256:v3:8e5731c36a41312dbb66f5dd705c482fa2bd30d4c7a278bc0b6ccefd5dee60ff
[Planned Source]: f767e5609ce398ad1103896ccc3ab71813f37e84acfd34d961849eee8ae8ccbd

- A. Approve Plan
- B. Request Changes
- C. I'll edit the files

[Answer]: A. Approve Plan
