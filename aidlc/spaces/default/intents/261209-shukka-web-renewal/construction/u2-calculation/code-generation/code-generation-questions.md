# Code Generation Plan Approval

AI-DLC writes this file when it asks you to approve the plan. To answer here
instead of in chat, write your answer after `[Answer]:` and tell me in chat when you are done.

## Plan Approval

Approve the code plan for u2-calculation?

- Builds: 出荷の計算の部品（10 進数だけで、配合の反映・列の割り当て・順算・判定・逆算・納入書の項目・表示用の文字を計算する。TypeScript の関数の集まり）
- Touches: 新規は `src/calc/`、`tests/u2/`。u1 の設定への追加（`package.json`・`eslint.config.js`・`vitest.config.ts`・`tsconfig.server.json`・`README.md`。追加だけで、u1 のコードは変えない）
- Tests: 約 100 件（操作ごと・規則ごとの単体、入力の検査、境界値、時間の測定。Vitest）。`src/calc/` に行 80% 以上を `npm run check` で確かめる
- 性能の修正（Loop-back 1。Build and Test の指摘）: 「1 伝票の計算は 1000 回の平均で 20 ミリ秒以内」（NFR9.1(a)）が約 24 ミリ秒で未達のため、`src/calc/` の中の 10 進数の生成・変換・重複した計算を減らして速くする（Step 18〜21）。丸め・桁・計算順序・公開の入出力・目標の値・テストの期待は変えない。既存の Step 1〜...
- テストの進め方は、チームの決まりの test-after（各層を先に実装し、そのあとで、その層のテストを書いて実行する）。確認のコマンドは `npm run check`。このユニットだけのテストは `npx vitest run tests/u2`。

Full plan: aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u2-calculation/code-generation/code-generation-plan.md
Test instructions: aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u2-calculation/code-generation/unit-test-instructions.md

[Approval Fingerprint]: sha256:v3:4abcd58a0751f8cb4e38ac41a1f56ffce4acf9e0cb18c25b5edb2061f9d6f6f9
[Planned Source]: d2ef2f33862551018be84f2b61d7ff064504489b386a3c5e8e2d7bb742ff596d

- A. Approve Plan
- B. Request Changes
- C. I'll edit the files

[Answer]: A. Approve Plan
