# 意図のまとめ — 出荷処理の Web システム刷新

## Problem Statement

- 生コンクリートの出荷管理を行う現行の Windows デスクトップアプリ（legacy-shukka）の出荷処理を調べ、現行の業務ルール・画面・データ・帳票を文書にする。[desc]
- その調査をもとに、出荷処理を Web システムとして刷新する。[desc]
- 現行アプリで最も困っているのは、ブラウザなど Windows アプリ以外から使えないこと。[Q1]

## Target Customer

- 主な利用者は、出荷・計量の担当者。[Q2]
- 刷新の範囲や優先順位は、依頼者本人が決める。[Q5]

## Success Metrics

- 同じ入力から、旧システムと同じ納入書・単位量の数値が出ること。[Q4]
- 上記以外の成功指標（入力時間の短縮、同時利用での番号の重複なし など）は、今回の回答では選ばれていない。[Q4]

## Initiative Trigger

- 刷新に取り組む理由は、AI 駆動開発の進め方を試す・検証するため。[Q3]

## Initial Scope Signal

- 選ばれた進め方: `mvp`（workflow-selected）[scope]
- 初版で外す範囲として確認されたもの: なし。[Q6]
- 調査の対象は旧システムの出荷処理。新しい Web 側の既存フォルダ（`new-shukka`、`new-shukka-pstack`）は参照しない。[desc]

## Assumptions & Open Questions

None.
