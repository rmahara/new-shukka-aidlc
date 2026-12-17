## Review

**Verdict:** READY
**Reviewer:** aidlc-architecture-reviewer-agent
**Date:** 2026-12-09
**Iteration:** 1
**Verdict Dictated:** no

**Prior findings**

| ID | Severity | Where | Status |
|---|---|---|---|

**New findings**

| Severity | Location | Finding | Required action |
|---|---|---|---|
| Minor (non-blocking) | aidlc/spaces/default/intents/261209-shukka-web-renewal/inception/domain-design/decisions.md > ADR-001〜006、ADR-008、ADR-009 の Alternatives Rejected | ADR-007 だけが 3 案を挙げ、ほかの 8 本は却下した案が 1 つしかない。トレードオフがある決定（ADR-004 の採番、ADR-005 の Settings 分離、ADR-008 の権限の確認の置き場所など）は、フェーズの決まり（少なくとも 2 案）を満たしていない。 | 各 ADR に、もう 1 案（例: ADR-004 は DB の採番機能や楽観ロック、ADR-008 は入口で全操作に権限を確かめる案）を足す。足せない ADR は、トレードオフが無い理由を 1 行書く。 |
| Minor (non-blocking) | components.md > ADR-007 と yaml の dependents / depends_on | 見張りの登録（ShippingPlan・ShippingRecord・DynamicLoad が、MasterData と ShippingPlan・ShippingRecord の「使われているか」の口に登録する）は、実行時には MasterData → 見張り → ShippingPlan → MasterData の呼び出しの輪になる。型の上の依存は逆転させて非循環にできており、手で確かめた yaml の辺（下記）も非循環だが、yaml にも図にもこの登録の関係がなく、機械の検査には見えない。登録を行う組み立て役（起動時）も部品として書かれていない。 | yaml の interaction か ADR-007 に、「見張りの口」を持つ側（MasterData・ShippingPlan・ShippingRecord）と登録する側の対応を表で足す。口の所有者が上流であること、組み立て役の置き場所（WebInterface か別か）を明記する。件数付きの応答（AC2.1.4・AC3.2.3・AC4.2.3）と、AC2.3.5（使用中ビンの小数桁を減らす警告）も同じ口を使うと書く。 |
| Minor (non-blocking) | components.md > Identity / WebInterface、decisions.md > ADR-008 | AC1.1.1・AC1.2.2 のサーバー側の強制が、持ち主のない状態になっている。ログイン確認は「入口（WebInterface）」で行うとあるが、WebInterface は画面の部品で、ブラウザを外部依存にしている。サーバーに直接送られた ShippingPlan・ShippingRecord・DynamicLoad・Reporting への呼び出しの未ログイン拒否と、「現在の利用者」を MasterData・Settings に渡す仕組み（セッションの伝え方）は、どこにも決まっていない。 | WebInterface に「画面」と「サーバー側の入口（全呼び出しのログイン確認・現在の利用者の受け渡し）」の 2 つの役割があることを明記するか、入口を別の部品として切り出す。どちらにするかを Assumptions に書く。 |
| Minor (non-blocking) | components.md > 外部への依存、decisions.md > ADR-004・ADR-007 | 保存先を 6 つの論理的な database に分けて書きつつ、採番を「同じ取引の中」で行うと決めている（ADR-004）。また、見張りを「起動のときに登録」する（ADR-007）のは、全部品が 1 つのプロセスにある前提で、配置はあとで決める（ADR-001）という記述と食い違う。さらに NFR2（2 つのタブで重複しない）は、最大＋1 が同じ取引の中にあるだけでは満たせず、一意性の制約か直列化が要る。伝票の登録中に予定を削除するような、部品をまたぐ「確認してから削除」の競合も扱いがない（旧アプリは外部キーが無効）。 | Assumptions に「全部品が 1 つのプロセスと 1 つのデータベースにある」前提を明示する。採番は、識別子の一意性（主キー）による重複の拒否、またはロック／直列化で守る、と ADR-004 に 1 行足す（実現方法は Functional Design）。ADR-007 に、確認と削除の競合の扱いを Open Question として足す。 |
| Minor (non-blocking) | components.md > 部品のカタログ（ShippingPlan、ShippingRecord、DynamicLoad、MasterData の behaviour） | NFR2 の後半「更新の対象の行が他の画面で削除されていたら知らせる」を受け持つ部品が書かれていない。AC2.2.5（反映していない配合は保存しない）も、サーバー側で「反映済み」を何で判定するか（再計算して突き合わせるのか、画面の状態か）が書かれていない。 | 各保存の部品の behaviour に、対象の行が無い更新・削除の扱いを 1 行足す。MasterData に、反映済みの判定の方法（Contract Design で決める旨）を Assumptions に足す。 |
| Minor (non-blocking) | components.md > エンティティ（MixBinLine、ShippingRecord の behaviour）と entity の詳細さ | MixBinLine は mixNumber を持つが、Mix への参照が書かれていない（同じ部品の中だが、Batch → Slip などと扱いが違う）。ShippingRecord の behaviour に「整数 2 桁・小数 2 桁」と桁が書かれているのに、冒頭では項目の型・桁は Functional Design とある。Bin の `isInUse` は「使用しているか」の旗か「使われているか」の結果か分かりにくい（AC2.3.3 の「使用を外したビンも数える」と、ADR-007 の「使用中」と紛らわしい）。 | MixBinLine → Mix の参照を足す。桁の記述は Functional Design へ回すか、requirements 由来の仮置きと書く。`isInUse` は、旗の意味に合う名前（例: isActive）に直すか、意味を 1 行足す。 |
| Minor (non-blocking) | aidlc/spaces/default/intents/261209-shukka-web-renewal/inception/domain-design/traceability.json | target が、部品名（Identity、ShippingRecord など）とエンティティ名（Contract、Slip など）の混在で、粒度が揃っていない。US6.1 は ReportCalculation だけだが、基準の保存（AC6.1.6）は Settings、帳票の組み立ては Reporting も受け持つ。US2.2 も ReportCalculation（反映）が抜けている。US8.1・US8.2 は Deferred だが、US8.1 の「管理者が取り込む」を「開発者が取り込む」に読み替える決定（ADR-006）が、上流の stories.md にまだ反映されていない。 | target を部品名に統一し、1 つのストーリーに複数の部品を書く（US2.2 → MasterData, ReportCalculation、US6.1 → Reporting, ReportCalculation, Settings, WebInterface）。ADR-006 の読み替えを、承認のときに人間が確かめる項目として明示する。 |
| Minor (non-blocking) | components.md > Reporting の depends_on | Reporting は 5 つの保存の部品を、部品ごとの同期呼び出しで読む。AC6.1.7（36 伝票を 10 秒以内）と NFR9 に対して、伝票ごとに呼ぶ形（N+1）になる危険がある。まとめて読む口の要否が、どこにも書かれていない。 | Assumptions に「Reporting は、出荷日・出荷No の範囲でまとめて読む口を各部品に求める」と書き、Contract Design の入力にする。 |

**手で確かめた結果（参考）**

- 部品名は 9 つとも重複なし。`depends_on` と `dependents` は 9 部品すべてで対称（Identity→{MasterData, Settings, WebInterface}、MasterData→{ShippingPlan, DynamicLoad, Reporting, WebInterface}、ReportCalculation→{MasterData, Reporting} など、辺 20 本が両方向で一致）。自己依存なし。
- 辺（呼ぶ向き）: WebInterface→{Identity, MasterData, Settings, ShippingPlan, ShippingRecord, DynamicLoad, Reporting}、Reporting→{MasterData, Settings, ShippingPlan, ShippingRecord, DynamicLoad, ReportCalculation}、DynamicLoad→{ShippingRecord, MasterData}、ShippingRecord→ShippingPlan、ShippingPlan→MasterData、MasterData→{Identity, ReportCalculation}、Settings→Identity。トポロジカル順は ReportCalculation／Identity → MasterData／Settings → ShippingPlan → ShippingRecord → DynamicLoad → Reporting → WebInterface。循環なし。
- 12 のエンティティは、それぞれちょうど 1 つの部品が持ち、識別子がある。`references` の 7 件はすべて、`owned_by` の部品の下に宣言済み（Bin・Contract・Mix は MasterData、ShippingPlanEntry は ShippingPlan、Slip は ShippingRecord、Batch は DynamicLoad）。DB・ブラウザは `external_dependencies` に置かれ、部品になっていない。
- 人が読む表（部品の図・一覧・持ち主・外部依存）は yaml と一致している。
- 旧システムの規則の実現: 最大＋1（ADR-004 で各持ち主の保存の中。上記の一意性の補足が要る）、外部キー無効（ADR-007 の見張りで代替）、AwayFromZero の 10 進計算（ReportCalculation に一本化され、依存なしで単独に検証できる）は、この分け方で実現できる。NFR1・NFR2 を受け持つ部品は、それぞれ ReportCalculation と、採番を持つ 3 部品で識別できる。
- 技術・配置の漏れ: 製品名・言語・サーバー台数の決定は見当たらない。ただし上記のとおり、1 プロセス・1 データベースの前提が ADR-004・ADR-007 に入り込んでいる。

### Summary

部品の分け方は、非循環で、yaml・図・表が一致し、エンティティの持ち主と参照も正しく、旧システムと同じ数値と採番を実現できる形になっている。ADR-007 の見張りの登録は、型の上では循環にならない整った解だが、yaml に現れない実行時の輪と、単一プロセス・単一データベースの前提を持つので、記録を足してほしい。残りは、後の段階を誤らせない範囲の Minor で、承認のときに人間が選べる。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
