# Code Generation Plan Approval

AI-DLC writes this file when it asks you to approve the plan. To answer here
instead of in chat, write your answer after `[Answer]:` and tell me in chat when you are done.

## Plan Approval

Approve the code plan for u5-shipping-record?

- Builds: 出荷実績（伝票）の、保存・検査・採番（伝票No・当日伝票累計台数）・削除の拒否（バッチがあるとき）・下流への参照（C5）・u4 の口への見張りの登録・u5 自身の口（`SlipUsagePort`）と起動の確認、画面 S-3 出荷実績
- Touches: 新規は `src/server/slip/`、`src/web/slip/`、`tests/u5/`。u1・u3・u4 への追加は、`src/server/db/schema.ts`（表の追加）、`src/server/app.ts`・`src/server/main.ts`（組み立て・起動の確認・`SLIP_UNIT`）、`src/server/logger.ts`（伏せ...
- Tests: 約 110 件（表・保存の層・規則・API・画面・禁止の規則・時間。Vitest）。全体で行 80% 以上を `npm run check` で確かめる
- テストの進め方は、チームの決まりの test-after（各層を先に実装し、そのあとで、その層のテストを書いて実行する）。確認のコマンドは `npm run check`。このユニットだけのテストは `npx vitest run tests/u5`（`unit-test-instructions.md`）。

Full plan: aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u5-shipping-record/code-generation/code-generation-plan.md
Test instructions: aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u5-shipping-record/code-generation/unit-test-instructions.md

[Approval Fingerprint]: sha256:v3:79adfe787bc58698a95e31ce592ae8d8ee67d9d733015fe55cac76c349a0a5df
[Planned Source]: e44a3b21318a54f4fe2704e6fbb15135e899b4a1dbb600a3fceebcea4a4b999c

- A. Approve Plan
- B. Request Changes
- C. I'll edit the files

[Answer]: A. Approve Plan
