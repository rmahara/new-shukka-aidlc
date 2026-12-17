## Review

**Verdict:** READY
**Verdict Dictated:** no
**Reviewer:** aidlc-architecture-reviewer-agent
**Iteration:** 1

### Prior findings
なし

### New findings

| ID | Severity | Location | Finding | Required action |
| --- | --- | --- | --- | --- |
| N1 | Minor | construction/u5-shipping-record/functional-design/rules.md > BR43.2 | u4 の起動確認（src/server/plan/portCheck.ts）は、`PLAN_PORT_EXPECTED = ['u5']` のうち、組み込みの一覧 `BUILT_IN_UNITS`（src/server/master/guardCheck.ts。現在は空）に入っているものだけを検査する。u5 自身が `BUILT_IN_UNITS` に `u5` を足す作業は、BR43.2・W7 のどちらにも書かれていない（u6 の分は BR43.3 に書いてある）。足し忘れると、見張りの登録が欠けても起動が通り、伝票がある予定を削除できてしまう。 | BR43.2 に「`BUILT_IN_UNITS` に `u5` を足すのは u5 のコード生成の作業」と明記する。あわせて、登録が欠けたときに起動が失敗するテストを、確認事項に挙げる。 |
| N2 | Minor | construction/u5-shipping-record/functional-design/rules.md > BR40.2（予定のキーの検査）・functional-spec.md > 操作の表（PUT・DELETE の宛先） | 予定のキーの形の検査は「形が正しいこと」とだけ書かれ、出荷日の範囲（2000〜2099）・出荷No（1〜3 桁）・枝番（1〜2 桁）・伝票No（1〜999）が書かれていない。u4 には `isValidShipDate`・`parsePlanKey` があり、基準が決まっている。PUT・DELETE の宛先の形が誤っているときの結果（400 か 404 か）も未記載で、実装者が推測する余地がある。 | 予定のキーと宛先の検査を、u4 の BR30.2・`parsePlanKey` と同じ基準（年 2000〜2099、桁数）にそろえると書く。宛先の形の誤りは invalid_input（400）と決める。 |
| N3 | Minor | construction/u5-shipping-record/functional-design/entities.md > 保存先の決まり（製造量・CHECK） | 製造量は文字（`4.00`）で保存するのに、「0 より大きい」を表の CHECK で持つとある。文字の列への単純な比較では、`0.00` や `00.01` で期待どおりに働かない。また属性表の `type: decimal` は、「文字列で持つ」という制約の文と食い違って読める。 | 属性の type を、保存の形（小数 2 桁の文字列）に合わせて書き直す。CHECK は、桁の形（`^[0-9]{1,2}\.[0-9]{2}$`）と「全部 0 ではない」を表す式にするか、アプリ側の検査だけで守ると明記する。 |
| N4 | Minor | construction/u5-shipping-record/functional-design/rules.md > BR41.1・BR41.2（上限超過の conflict）、contract-summary.md C8 `/api/slips` POST | 上限（伝票No 999・当日伝票累計台数 9999）の超過は conflict（409）にするが、C8 の 409 の説明は「予定がない／採番の失敗」だけで、上限超過を含まない。意味の取り違えは起きにくいが、契約と設計の文言が合っていない。 | C8 の 409 の説明に「番号の上限」を足すか、機能仕様の操作の表に、上限超過が採番の失敗の一種であると書く。 |
| N5 | Minor | construction/u5-shipping-record/functional-design/entities.md > 関係（Slip ← Batch） | バッチがある伝票の削除拒否は、アプリの見張り（BR43.1・BR43.3）だけが裏付けで、保存先の外部キー（RESTRICT）は u6 側の作業になる。u4 と同じ作りだが、u6 の設計が外部キーを持たないと、取引の外の書き込みでは守れない。 | u6 の設計への申し送りとして、バッチから伝票への外部キーを RESTRICT で持つことを、BR43.3 または entities.md に 1 行で書く。 |

### 確認した観点（問題なし）

- AC4.1.1〜AC4.2.5 は、すべて規則・ワークフローで満たされる。traceability.json の対応先は、rules.md の ID と一致する。
- 旧システムの再現（採番 MAX+1、欠番を埋めない、最大の再利用、修正できる項目、バッチによる削除拒否と取引内の再確認、一覧の並びと開いたときの日）は、legacy-investigation.md の §1.6・§2.3・Q7 と合っている。
- u4 の実装との整合: `PlanUsageGuard`（`registrant`・同期の `countUsages(planKey)`・`countMany(planKeys)`）の形、`parsePlanKey` の使用、「出荷実績」の usedBy 名、`PlanReference.getPlan` が同期で同じ接続を使うことは、BR43.2・BR40.3 の記述と矛盾しない。
- 依存の向き: u5 は u3 の口に登録しない。u5→u4、u6→u5 の向きだけで、C7 と合っている。
- 同時登録: 確認→採番→保存を `BEGIN IMMEDIATE` の取引の中で行い、一意の制約は取引の外の書き込みへの裏付けだけ（conflict）という置き方は、u4 で確かめた事実と矛盾しない。
- 実データ・new-shukka の参照の混入は見つからなかった。

### Summary

Critical・Major に当たる指摘はなく、設計は旧システムの動き・C5/C7/C8・u4 の実装と整合している。残るのは、起動の確認の組み込み一覧への追加、キーの検査基準、製造量の CHECK、契約の文言、u6 への申し送りという、実装者が推測しかねない Minor 5 件のみ。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
