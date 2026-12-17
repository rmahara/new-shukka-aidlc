# ユニットをまたぐ追跡（最終のカバレッジの確認）— 出荷処理の Web システム

実行: `aidlc engine sensor-traceability --stage build-and-test`（2026-12-17。Loop-back 1 のあとの再実行でも、結果は同じ: `pass: true`・`uncovered: []`・終了コード 0）。出力の元は、u1〜u8 の `code-generation/` の `traceability.json`（受け入れ基準 AC と要件 FR・NFR を、どのユニットのどのファイルが作ったか）。

**判定: 合格（センサーの出力は `pass: true`・`uncovered: []`）。前回の所見 1（AC2.4.2・AC2.4.4）は、Loop-back 2 のテストの追加で解決した（下の「解決」）。**

## 件数

| 種類 | 件数 | 作られている（built） | N/A（理由つき） | 未カバー |
|---|---|---|---|---|
| 機能要件 FR | 34 | 34 | 0 | 0 |
| 非機能要件 NFR（大分類 NFR1〜NFR9） | 9 | 9 | 0（細目の N/A は各ユニットの理由つき。下記） | 0 |
| 受け入れ基準 AC | 91 | 87（作ったユニットとファイルあり） | 4（理由あり。下記） | 0 |
| 合計 | 134 | 130（NFR・FR は作られているものとして数えた） | 4 | 0 |

- `handed_off`（あるユニットが N/A として別のユニットに渡し、どのユニットも作っていないもの）: 出力に項目がない（0 件）。
- 「作られている」は、ユニットの文書が、そのファイル（ソース・テスト）に対応づけたことを指す。**動作が確かめられた（Verdict が Met）ことではない。** 確かめた結果は `build-and-test-summary.md` の Target Verification Matrix にある。
- 画面のファイル（`src/web/**`）に対応づけた AC は、DOM エミュレータ（jsdom）での確認が最大で、実ブラウザでは確かめていない。

## 所見（Step 10 の「未カバーの要素」と、見落としの手がかり）

1. **AC2.4.2・AC2.4.4（会社名・工場名の印字）: センサーは `covered` だが、実際は u3 が u7 に渡し、u7 が追跡していない。**
   - u3 は 2 つとも N/A とし、「印字は u7」と書いた（`u3-master/code-generation/traceability.json`）。u7 の `traceability.json`・`code-summary.md` に、AC2.4.2・AC2.4.4 の記載がない。センサーの `built_in` は空で、N/A の理由だけが残るため `handed_off` に出なかった。
   - 実装はある: `src/server/report/deliveryNote.ts` の `joinNames`（片方が空ならもう一方だけ、両方空なら空欄。全角空白でつなぐ）、`unitWeighing.ts`（`companyName` を渡す）、`sources.ts`（C3 の会社名を読む）。
   - テストが確かめていない: u7 のサーバーのテストは、会社名・工場名の設定を使わない（`companyFactoryName: ''` の空の場合だけ）。画面のテストは、固定の見本（`テスト株式会社`）を描くことを見る（`tests/u7/web/unitWeighing.test.tsx`）。**「会社名を変更して登録すると、帳票に変更後の名前が印字される」「片方が空ならもう一方だけが印字される」を確かめるテストは、どこにもない。**
   - 扱い: `build-and-test-summary.md` に、`AC2.4.2`・`AC2.4.4` の行（Verdict は `Unverified`）を置いた。新しいテストは、この段階では書かなかった（親への報告事項）。
   - **解決（Loop-back 2 のあとの再実行）**: u7 に `tests/u7/server/companyName.test.ts`（11 件）が足され、成功した。`sensor-traceability` は AC2.4.2・AC2.4.4 を `built_in: u7-reporting: tests/u7/server/companyName.test.ts` と出す（N/A は消えた）。Matrix の 2 行は `Met`。上の「テストが確かめていない」は、Loop-back 2 の前の状態の記録。
2. **FR9.3（旧アプリの正解データとの全件の一致）は、道具が作られた（AC8.2.2・AC8.2.3）という意味で「作られている」。** 全件を比べて差 0 になること自体は、利用者の手の作業で、まだ行われていない（AC8.2.1 は N/A。正解データは利用者が手で控える）。`Unverified`（Matrix の `FR9.3`）。
3. AC8.1.4（実データが混ざっていないことの人の確認）は N/A（理由: 自動では確かめられない）。Matrix では、取り込み前の目視を `u8/NFR8.75(b)` として `Unverified` にした。
4. u8 の追跡に、u7 の要件（NFR1.13・NFR2.16・NFR3.12・NFR5.7・NFR6.8・NFR8.66・NFR9.20 など）が、「u7 の要件（このユニットの外）」の N/A で並ぶ。u7 側に作られているので、未カバーではない。

## 機能要件 FR → 受け入れ基準 AC（34 件。すべて AC を通して作られている）

| FR | 状態 | 通した AC（この AC が、下の AC の表で作られている） |
|---|---|---|
| FR1.1 | OK | AC2.1.1〜AC2.1.5 |
| FR1.2・FR1.3 | OK | AC2.2.1〜AC2.2.6 |
| FR1.4 | OK | AC2.3.1〜AC2.3.5 |
| FR1.5 | OK | AC2.4.1〜AC2.4.4（AC2.4.2・AC2.4.4 は所見 1） |
| FR2.1・FR2.2・FR2.5 | OK | AC3.1.1〜AC3.1.6 |
| FR2.3・FR2.4 | OK | AC3.2.1〜AC3.2.5 |
| FR3.1 | OK | AC4.1.1〜AC4.1.4 |
| FR3.2・FR3.3・FR3.4 | OK | AC4.2.1〜AC4.2.5 |
| FR4.1・FR4.2 | OK | AC5.1.1〜AC5.1.5 |
| FR4.3 | OK | AC5.1.1〜AC5.1.5・AC5.2.1〜AC5.2.4 |
| FR5.1〜FR5.6 | OK | AC6.1.1〜AC6.1.7 |
| FR6.1・FR6.2・FR6.3 | OK | AC6.2.1〜AC6.2.5 |
| FR7.1 | OK | AC1.1.1〜AC1.1.6 |
| FR7.2 | OK | AC1.2.1〜AC1.2.5 |
| FR8.1・FR8.2 | OK | AC7.1.1〜AC7.1.6 |
| FR8.3 | OK | AC7.2.1〜AC7.2.6 |
| FR9.1 | OK | AC8.1.1〜AC8.1.4 |
| FR9.2・FR9.3 | OK（FR9.3 は所見 2） | AC8.2.1〜AC8.2.3 |

## 非機能要件 NFR（大分類）→ 各ユニットの細目

| NFR | 状態 | 作ったユニットと細目の数 | N/A（理由つきの細目） |
|---|---|---|---|
| NFR1（数値の正確さ） | OK | u1〜u8 の細目 21 | u1 の NFR1.1・NFR1.2（10 進を扱うのは u2・u3 以降）、u8 の NFR1.13（u7 の要件） |
| NFR2（同時操作・番号） | OK | 26 | u7 の NFR2.14（取り込みは、アプリを止めて行う前提。専用のテストなし）、u8 の NFR2.16（u7 の要件） |
| NFR3（利用環境） | OK | 13 | u7・u8 の NFR3.12（u8 では u7 の要件。u7 では位置の近似を手の確認に回した） |
| NFR4（操作性） | OK | 20 | なし |
| NFR5（データの扱い） | OK | 7 | u8 の NFR5.7（u7 の要件） |
| NFR6（テストと品質） | OK | 10 | NFR6.6〜6.10 の一部（カバレッジの下限は設定と `npm run check` で確かめる。1 ファイルでは確かめない） |
| NFR7（動かし方） | OK | 89 | NFR7.2・7.33・7.41・7.43・7.49 の一部（構成の前提・README の 1 行・専用のテストなし） |
| NFR8（セキュリティ） | OK | 123 | u8 の NFR8.66（u7 の要件） |
| NFR9（性能） | OK | 41 | u3 の NFR9.1（u2 の対象）、u8 の NFR9.20・9.21・9.23・9.26（u7 の要件） |

- 細目ごとの確認の結果（Met・Not Met・Unverified）は、`build-and-test-summary.md` の Matrix にある。

## 受け入れ基準 AC → 作ったユニットとファイル（91 件）

`src/web/…` は画面、`src/server/…` はサーバー。テストのファイルを対応づけたものは、そのテストが AC を確かめる。

| AC | 状態 | 作ったユニット：ファイル |
|---|---|---|
| AC1.1.1 | OK | u1: `src/web/screens/LoginScreen.tsx` |
| AC1.1.2・AC1.1.3・AC1.1.4 | OK | u1: `src/server/identity/authService.ts` |
| AC1.1.5 | OK | u1: `src/server/identity/sessionStore.ts` |
| AC1.1.6 | OK | u1: `src/server/identity/initialUsers.ts` |
| AC1.2.1 | OK | u1: `src/web/screens/menuItems.ts`、u3: `tests/u3/server/apiSecurity.test.ts` |
| AC1.2.2 | OK | u1: `src/server/http/routeDef.ts`、u3: `tests/u3/server/apiSecurity.test.ts` |
| AC1.2.3 | OK | u1: `src/server/identity/authService.ts`、u3: `tests/u3/server/apiSecurity.test.ts` |
| AC1.2.4 | OK | u1: `src/server/identity/authService.ts`（u3 は「u1 へ受け渡し済み」の N/A。u1 が作っている） |
| AC1.2.5 | OK | u1: `src/shared/auth.ts`、u3: `tests/u3/server/apiSecurity.test.ts` |
| AC2.1.1・AC2.1.3・AC2.1.4・AC2.1.5 | OK | u3: `tests/u3/server/contractService.test.ts` |
| AC2.1.2 | OK | u3: `tests/u3/server/validation.test.ts` |
| AC2.2.1・AC2.2.5・AC2.2.6 | OK | u3: `tests/u3/server/mixService.test.ts` |
| AC2.2.2・AC2.2.3・AC2.2.4 | OK | u2: `tests/u2/reflect.test.ts`、u3: `tests/u3/server/mixService.test.ts` |
| AC2.3.1〜AC2.3.5 | OK | u3: `tests/u3/server/binService.test.ts` |
| AC2.4.1・AC2.4.3 | OK | u3: `tests/u3/server/settingsReference.test.ts` |
| AC2.4.2 | OK（Loop-back 2 のあと。u3 は N/A「印字は u7」） | u7: `tests/u7/server/companyName.test.ts`（所見 1 の解決） |
| AC2.4.4 | OK（Loop-back 2 のあと。u3 は N/A「印字は u7 の対象」） | u7: `tests/u7/server/companyName.test.ts`（所見 1 の解決） |
| AC3.1.1〜AC3.1.5 | OK | u4: `tests/u4/server/planService.test.ts` |
| AC3.1.6・AC3.2.1・AC3.2.2・AC3.2.5 | OK | u4: `tests/u4/server/reference.test.ts` |
| AC3.2.3・AC3.2.4 | OK | u4: `tests/u4/server/planService.test.ts` |
| AC4.1.1・AC4.2.2・AC4.2.3・AC4.2.4 | OK | u5: `tests/u5/server/slipService.test.ts` |
| AC4.1.2・AC4.2.5 | OK | u5: `tests/u5/web/slips.test.tsx` |
| AC4.1.3 | OK | u5: `tests/u5/server/validation.test.ts` |
| AC4.1.4 | OK | u5: `tests/u5/server/concurrency.test.ts` |
| AC4.2.1 | OK | u5: `tests/u5/server/reference.test.ts` |
| AC5.1.1・AC5.1.4・AC5.2.3 | OK | u6: `tests/u6/server/batchService.test.ts` |
| AC5.1.2・AC5.1.3 | OK | u6: `tests/u6/server/validation.test.ts` |
| AC5.1.5 | OK | u6: `tests/u6/server/concurrency.test.ts` |
| AC5.2.1 | OK | u6: `tests/u6/server/reference.test.ts` |
| AC5.2.2・AC5.2.4 | OK | u6: `tests/u6/web/batches.test.tsx` |
| AC6.1.1・AC6.1.6 | OK | u7: `tests/u7/web/unitWeighing.test.tsx` |
| AC6.1.2 | OK | u2: `tests/u2/columns.test.ts`、u7: `tests/u7/server/unitWeighing.test.ts` |
| AC6.1.3 | OK | u2: `tests/u2/forward.test.ts`、u7: `tests/u7/server/unitWeighing.test.ts` |
| AC6.1.4 | OK | u2: `tests/u2/judge.test.ts`、u7: `tests/u7/server/unitWeighing.test.ts` |
| AC6.1.5 | OK | u2: `tests/u2/backward.test.ts`、u7: `tests/u7/server/unitWeighing.test.ts` |
| AC6.1.7 | OK | u7: `tests/u7/timing/performance.test.ts` |
| AC6.2.1 | OK | u7: `tests/u7/server/api.test.ts` |
| AC6.2.2・AC6.2.3・AC6.2.4 | OK | u2: `tests/u2/deliveryNote.test.ts`、u7: `tests/u7/server/api.test.ts` |
| AC6.2.5 | OK | u7: `tests/u7/web/deliveryNote.test.tsx` |
| AC7.1.1・AC7.1.2 | OK | u1: `src/web/frame/inputChecks.ts` |
| AC7.1.3 | OK | u1: `src/web/frame/ConfirmDialog.tsx` |
| AC7.1.4 | OK | u1: `src/web/frame/useSubmitGuard.ts` |
| AC7.1.5 | OK | u1: `src/web/frame/messages.ts` |
| AC7.1.6 | OK | u1: `src/web/frame/ListStates.tsx` |
| AC7.2.1 | OK | u1: `src/web/frame/enterMove.ts` |
| AC7.2.2 | OK | u1: `src/web/frame/useRowSelection.ts` |
| AC7.2.3 | OK | u1: `src/web/screens/MenuScreen.tsx` |
| AC7.2.4 | OK | u1: `src/web/frame/frame.css` |
| AC7.2.5 | OK | u1: `src/web/frame/StatusMessage.tsx` |
| AC7.2.6 | OK | u1: `src/web/screens/menuItems.ts` |
| AC8.1.1 | OK | u8: `tests/u8/import/importFlow.test.ts` |
| AC8.1.2・AC8.1.3 | OK | u8: `tests/u8/import/mapping.test.ts` |
| AC8.1.4 | N/A（人の確認） | 自動は `tests/u8/guards/structure.test.ts`（DB が追跡されない・`local-data/` が無視される）。実データの目視は利用者の作業（所見 3） |
| AC8.2.1 | N/A（利用者の手の作業） | 読み込みと検算の部品は `tests/u8/reconcile/truthLoad.test.ts`・`truthCheck.test.ts`。正解データを作る作業は利用者（所見 2） |
| AC8.2.2 | OK | u8: `tests/u8/reconcile/reconcileCompleteness.test.ts` |
| AC8.2.3 | OK | u8: `tests/u8/reconcile/diffReport.test.ts` |

- AC の件数の確認: 表に並べた AC は、AC1.1（6）+AC1.2（5）+AC2.1（5）+AC2.2（6）+AC2.3（5）+AC2.4（4）+AC3.1（6）+AC3.2（5）+AC4.1（4）+AC4.2（5）+AC5.1（5）+AC5.2（4）+AC6.1（7）+AC6.2（5）+AC7.1（6）+AC7.2（6）+AC8.1（4）+AC8.2（3）= 91。
- N/A の 4 件（ユニットの文書の N/A。Loop-back 2 の前の数え方）: AC2.4.2・AC2.4.4（u3 の N/A。Loop-back 2 で u7 のテストが足され、所見 1 は解決。現在、この 2 件は u7 が built_in）と、AC8.1.4・AC8.2.1（u8 の N/A。人の作業）。AC1.2.4 は u3 側で「u1 へ受け渡し済み」の N/A だが、u1 が `authService.ts` で作っているので、OK として数えた。

## ユニットをまたぐ流れでの確かめ方（参考）

境界ごとのテストは `integration-test-instructions.md` に書いた（u1 の認証 → 各 API、u3 → u4 → u5 → u6 → u7 の見張りと参照、u2 の計算と u3・u7、u8 の取り込み → 突き合わせ → u7 の帳票）。

## Sources

- `aidlc engine sensor-traceability --stage build-and-test` の出力（134 ID）。
- `code-generation/traceability.json`・`code-generation/code-summary.md`（u1〜u8）の対応表。
- `code-generation/code-generation-plan.md`・`unit-test-instructions.md`（u1〜u8）。
- 所見 1 の確認: `src/server/report/deliveryNote.ts`・`unitWeighing.ts`・`sources.ts`、`tests/u7/**`（会社名・工場名の検索）、`inception/user-stories/stories.md`（AC2.4.2・AC2.4.4）。

## Assumptions & Open Questions

- （解決済み）AC2.4.2・AC2.4.4 は、Loop-back 2 で u7 のテストとして足された。この段階では、テストを足していない。
- センサーが、「別のユニットに渡した N/A」を `handed_off` に出す条件（理由の書き方）は、センサーの仕様による。今回の 2 件が出なかった理由は、確かめていない。[assumption]

## Review

- 判定は、センサーの出力（合格）に、所見 1 の手がかり（Loop-back 2 の前は Matrix の Unverified 2 行。現在は Met）を足したもの。AC の件数 91 と FR 34・NFR 9 は、出力の件数と一致する。
