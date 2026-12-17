# CI の構成 — 出荷処理の Web システム

## 結論: 自動実行の設定は作らない

- GitHub Actions・buildspec・Jenkins などの設定ファイルは作らない。
- 理由: `team.md` が「テストは手元で実行する。自動の実行（CI）は使わない」と定め、依頼者の決定（メッセージ 91dc01c5）も同じだった。「動かす」は自分の PC で起動できることで、配布や環境ごとの流れもない。
- 代わりに、「マージ前に手元で `npm run check` を通す」品質の関門を、手元の確認手順として置く（下記と `quality-gates.md`）。

## 手元の確認手順（マージ前に、`develop` 上で、この順に行う）

作業の場所はワークスペースの根。出どころは `build-and-test/build-instructions.md`。

| 順 | コマンド | 内容 | 目安 |
|---|---|---|---|
| 1 | `npm install` | 依存の取り込み（`package-lock.json` の版）。変えていなければ省ける | 1 分以内 |
| 2 | `npm run check` | 型（`tsc` 2 本）→ ESLint → Prettier → `vite build` → Vitest とカバレッジ。途中で失敗したらそこで止まる | 約 3 分 40 秒〜6 分 |
| 3 | `npm audit` | 依存の安全の確認（指摘 0 件）。ネットワークが要る | 数十秒 |
| 4 | `npx vitest run --project timing` | 時間のテスト。`npm run check` では飛ばされるため別に実行する | 約 2 分 |

- 全体の所要の目安は、約 4〜6 分（1〜3）。2 分を超えるので、バックグラウンドで実行して完了を待つ。
- 時間のテスト（4）は、パソコンが静かなときに行う。ほかの重い処理（別のプロジェクトのテストなど）が同じ PC で動いていると、u2 の 1 伝票（20 ミリ秒）のように余裕が小さい目標が割れる。割れたときは、目標を下げず、静かなときにやり直す。
- 1 つでも失敗したら、直してからマージする。ESLint の失敗は、マージの前に直す（`team.md`）。カバレッジの下限は下げない。

## 将来 CI を使うことにした場合に写すコマンド（設定ファイルは作らない）

自動実行を使うと決めたとき、設定ファイルに写すコマンドは、上の表の 1〜4 と同じ。追加の注意は次のとおり。

- Node.js 22 以上と npm（今回の実行は Node 24・npm 11）。
- 秘密の値は要らない（テストが、乱数のパスワード・一時のデータベース・空きポートを用意する）。
- 時間のテストは、実行する機械が混んでいると割れうる。CI に載せるなら、専用の静かな実行環境にするか、合否に含めない扱いを依頼者が決める。
- 実ブラウザの確認と旧アプリとの突き合わせは、コマンドでは自動にならない（`quality-gates.md` の「保証しないこと」）。

## Sources

- [Q1] [Q3] [Q4]: `ci-pipeline-questions.md`。依頼者の決定（メッセージ 91dc01c5）。
- [memory:M1] `team.md`（`## Testing Posture`・`## Deployment`・`## Way of Working`）。
- `construction/build-and-test/build-instructions.md`（コマンドと所要時間の元）、`construction/build-and-test/build-and-test-summary.md`（既知の限界）。
- `code-summary`（u1〜u8 の `code-generation/code-summary.md`。作ったものとテストの数の元）。
- [desc] 段階の手順 `construction/ci-pipeline.md`（Step 4。ここでは、設定ファイルの代わりに手元の手順を置く）。

## Assumptions & Open Questions

- 所要の目安（約 4〜6 分）は、Build and Test の実測（`npm run check` が 3 分 40 秒〜6 分）に、`npm audit` を足した見積もり。時間のテストの約 2 分は含めない。機械の状態で変わる。[assumption]
- 手元の手順は、人が守る約束で、コマンドが強制するものではない（git のフックなども作らない）。強制が要るかは、依頼者が決める。[assumption]
