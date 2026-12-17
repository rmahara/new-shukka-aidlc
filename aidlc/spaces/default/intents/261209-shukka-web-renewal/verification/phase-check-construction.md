# Construction から Operation への確認

**判定: 条件つきの合格（pass with accepted Unverified）**

追跡の記録は欠けておらず、各ユニットの最後のレビューに未解決の指摘はなく、横断の FR・NFR・AC の関門も通っている。ただし、確かめられていない項目（Unverified）が 23 件残る。依頼者が Build and Test で Accept failure を選んで受け入れた（メッセージ fe2c3fb2・96859987）。この判定は、その受け入れを前提とする。

## 確認したもの

| 確認 | 記録 | 結果 |
|---|---|---|
| 横断の追跡 | `construction/build-and-test/cross-unit-traceability.md` | あり。`pass: true`・未カバー 0。FR 34・NFR 9・AC 91（作られている 87・N/A 4）。AC2.4.2・AC2.4.4 は Loop-back 2 で解決 |
| 全ユニットの作成 | u1〜u8 の `code-generation/traceability.json` | 8 ユニットすべてあり |
| 全ユニットの試験 | `build-and-test/test-results.md` | `npx vitest run tests/u1`〜`tests/u8` すべて成功。`npm run check` は終了コード 0（1888 件成功・行カバレッジ 97.53%）。`npm audit` は 0 件 |
| 各 code-generation の指摘 | u1〜u8 の `code-generation/reviews/` の最後のレビュー | すべて READY（u5・u8 は 1 回目が NOT-READY で、修正のあと 2 回目で READY）。未解決の指摘なし。u7 の Loop-back 2（テストの追加）は、実装を変えない追加で、追加のレビューは行っていない |
| 目標の確認 | `build-and-test/build-and-test-summary.md` | Met 233・Not Met 0・Unverified 23・N/A 1 |
| 関門がコマンドを強制するか | `construction/ci-pipeline/quality-gates.md`・`ci-config.md` | 関門 G1〜G7 は、Build and Test の `build-instructions.md` のコマンドと一致する。ただし、自動実行はなく、手元の手順として決めた（依頼者の決定 91dc01c5）。人が守る約束で、機械的な強制はない |

## 残る項目（未解決の指摘ではないが、確かめられていない）

| 項目 | 件数 | 扱い |
|---|---|---|
| 実ブラウザでの確認（Node と jsdom では通過） | 19 | Unverified。依頼者が受け入れた |
| 人の作業（FR9.3 の全件の突き合わせ・NFR6.10(b)・NFR7.57・NFR8.75(b)） | 4 | Unverified。依頼者が受け入れた |
| u2 の時間のテスト（1 伝票 20 ミリ秒）が、パソコンの負荷で割れうる | 1（目標は Met。余裕が小さい） | 目標は下げていない。静かなときに実行する（`quality-gates.md`） |

## 判定の理由

- 追跡の記録に欠けはなく、未解決の指摘はなく、Not Met は 0。コマンドの関門も、手元の手順として Build and Test のコマンドと一致している。
- Unverified 23 件は、コードを直しても解消できず（実ブラウザの確認と、旧アプリを使う人の作業が要る）、依頼者が受け入れた。「合格」ではなく「受け入れた Unverified つきの合格」として記録する。Operation に進むとき、この 23 件を引き継ぐ。
- 関門が手元の手順であることは、依頼者の決定どおり。強制が要るかは、依頼者が決める。

## Sources

- `construction/build-and-test/cross-unit-traceability.md`、`build-and-test-summary.md`、`test-results.md`、`build-instructions.md`。
- u1〜u8 の `construction/uN-*/code-generation/traceability.json` と `reviews/`。
- `construction/ci-pipeline/quality-gates.md`、`ci-config.md`、`ci-pipeline-questions.md`。
- 依頼者の決定: メッセージ 91dc01c5（CI を使わない）、fe2c3fb2・96859987（Build and Test で Accept failure）。
- [memory:M1] `team.md`（`## Testing Posture`・`## Deployment`）。
- 前回の確認の書き方: `verification/phase-check-inception.md`。

## Assumptions & Open Questions

- 各ユニットの「最後のレビューが READY」を、未解決の指摘なしとみなした。レビューの本文の全件は読み直していない。[assumption]
- 「条件つきの合格」という判定は、依頼者の Accept failure に基づく。Unverified をどう扱うか（Operation での実ブラウザの確認など）は、依頼者が決める。
