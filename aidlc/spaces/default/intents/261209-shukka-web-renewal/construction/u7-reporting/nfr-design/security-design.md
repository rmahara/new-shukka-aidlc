# 安全の設計 — u7-reporting

元になった資料: `nfr-requirements/security-requirements.md`（NFR8.59〜NFR8.63）、`functional-design/rules.md`（BR60.1・BR60.2・BR61.1・BR61.3・BR62.3・BR64.2・BR65.1・BR65.3・BR66.2・BR66.3）、`tech-stack-decisions.md`（T47〜T54）、u1・u3・u5・u6 の `security-design.md`、実装（`src/server/http/{routeDef,schemas,headers,errors}.ts`・`src/server/slip/{routes,slipKey}.ts`・`src/server/batch/routes.ts`・`src/server/logger.ts`・`src/server/master/operationLog.ts`）。

方針は u3〜u6 と同じ。権限の確認は、操作の定義（`RouteDef` の `auth`）だけが行い、サービスは確認しない。u7 の 2 つの操作は、どちらも GET（読むだけ）で、`auth: 'required'`（管理者でなくてよい）。Origin の確認（書き込みに掛かる）の対象にならない。

## 1. 操作ごとの権限（NFR8.59）

| 操作 | 定義 | 権限 |
|---|---|---|
| GET `/api/reports/unit-weighing` | `auth: 'required'` | ログイン |
| GET `/api/reports/delivery-note/{shipDate}/{shipNo}/{branchNo}/{slipNo}` | `auth: 'required'` | ログイン |

- `required-admin` を、u7 の操作の定義に使わない。操作の一覧（`REPORT_OPERATIONS`。u6 の `BATCH_OPERATIONS` と同じ作り）と実装の突き合わせのテストで、`required-admin` が 1 つもなく、`auth: 'required'` がちょうど 2 つであることを、ソースの文字で確かめる。
- ログインなしは、u1 の入口が 401 にする（読み出しの口を呼ばない。ポートの差し替えで、呼ばれないことを確かめる）。
- 帳票の中身は、利用者の権限で変わらない。サービス（`ReportService`）は、`Session` を受け取らない作り（引数に権限の情報を持たない）にし、「権限によって中身を変える」ことを、型の上で書けなくする。
- 基準・差の桁は、2 つの GET の入力に含めない（受け取らない）。サービスは、`getReportCriteria`（u3）が返す保存済みの値だけを使う。`printCriteria` だけが、その回の帳票に効く入力（権限を問わない）。
- 一般の利用者が `PUT /api/settings/report-criteria` を送ると、u3 が forbidden にする（u7 は触れない）。画面は、一般の利用者の基準・差の桁の欄を `readOnly` にする（ボタンの表示だけに頼らない。サーバーが拒むのが本体）。

## 2. 入力の検査（NFR8.60）

形の検査は、u7 が自分で行う（Zod の `querystring` を使わない）。理由は 3 つ: (1) 欄ごとの誤りをすべて集め、旧システムの文で返すため（Zod の一般の誤りでは返せない）、(2) 同じ名前の項目が 2 回以上ある場合（配列になる）と、32 文字の上限を、値の検査より先に行うため、(3) `RouteDef` に query の定義の口がなく、u1 を変えないため（u1 の決まり）。

**単位量計量印字記録**（`condition.ts` の `parseUnitWeighingQuery(query)`。純粋な関数）:

| 順 | 検査 | 誤りの扱い |
|---|---|---|
| 1 | 受け付ける項目は、`shipDateFrom`・`shipDateTo`・`shipNoFrom`・`shipNoTo`・`printCriteria` の 5 つだけを、`Object.hasOwn` で読む（知らない項目は無視する。`__proto__` などの名前を読まない）。値は、文字 1 つであること。配列（同じ名前が 2 回以上）・文字以外は、その欄の invalid_input | 欄の名前と決まりの文だけ |
| 2 | 文字数の上限 32（前後の空白を除く前に調べる。`MAX_QUERY_VALUE_LENGTH`） | 超えた欄は、その欄の誤り 1 件にして、形の検査に進まない |
| 3 | 前後の空白を除いてから、形を調べる。出荷日（開始・終了）は必須で、`isValidShipDate`（u4 の入口。実在する日付で年 2000〜2099）。出荷No（開始・終了）は空欄可で、BR61.1 の形（`001`・`001-01`・`001-01-02`）。範囲外の番号（出荷No 000・枝番 00・伝票No 000 など）は、桁ごとの整数化（`digitsToInt`。`Number` を使わない）で調べ、範囲外の端の欄の誤りにする。`printCriteria` は、`true`・`false` のどちらか（省略は `true`。`1`・`TRUE`・空文字は誤り） | 欄ごとに集める |
| 4 | 前後の関係（3 が両方正しい場合だけ）。出荷日の開始が終了より後 → `shipDateFrom`。出荷No の開始が終了より後 → 「短い方の長さまでの文字で、文字コード順に比べる」（BR61.1。`002-01` と `002` は誤りにしない）→ `shipNoFrom` | 欄ごとに集める |

- 誤りが 1 つでもあれば、すべての欄の誤りを集めて invalid_input（400）で返し、何も読まない（読み出しの口を呼ばない）。誤りの文は、欄の名前・決まりの文だけで、入力された値そのものを入れない。文は、BR61.1 のとおり（日付の形は u1 の `InputChecks` の日付の文と同じ文）。
- 検査を通った入力は、`UnitWeighingCondition`（出荷日 2 つ・出荷No 2 つ〔空は空の文字〕・`printCriteria`）にする。`findSlips` に渡すのは、この型の値だけ。`findSlips` が invalid_input を返したら、想定外（`ReportReadError`。unexpected）にする（BR61.1）。
- 基準・差の桁の項目が query にあっても、受け取らない（無視される。1 で知らない項目として捨てる）。

**納入書の宛先**（`deliveryTarget.ts` の `parseDeliveryTarget(params)`）: 4 つのパスの値（出荷日・出荷No・枝番・伝票No）が、それぞれ `/` を含まず、`parseSlipKey`（u5 の入口。`{出荷日}/{出荷No}/{枝番}/{伝票No}` の形を読み、`digitsToInt` で整数にする。実在する日付・範囲を検査する）で読めること。読めなければ invalid_input。伝票がなければ not_found（u5 の `getSlip` の文のとおり）。`Number` を使わない。

**件数の上限**（どれも超えたら invalid_input。field は `shipDateFrom`。文は `limits.ts` の定数で、BR61.1・BR65.3 の文のとおり。件数を含めて 1 文字も入力の値を入れない）: 伝票 500 件（`findSlips` の戻りの件数）・バッチ 2000 件（`listBatchesOfSlips` の戻りの件数）・全ページ 1000 ページ（ページ分けのあと）。納入書は、同じ予定の伝票 200 件（`listSlipsOfPlan` の戻りの件数。field なし）。出荷日の範囲そのものには上限を置かない。

確かめ方は、NFR8.60 のとおり（範囲外の日付・存在しない日付・型違い・33 文字・2 回ある項目・形の誤った出荷No・範囲外の出荷No・開始と終了の逆転・`printCriteria=1`。誤りが複数あるときに全欄が返り、問い合わせが 0 回。誤りの文に入力が含まれない。基準・差の桁の項目が無視される）。`parseUnitWeighingQuery` は純粋なので、表のテスト（入力と期待の誤りの一覧）で網羅する。

## 3. SQL・10 進・XSS・印刷の指定（NFR8.61）

- **SQL を持たない**: `src/server/report/**` に `db.prepare`・`db.exec`・SQL の文字列を置かない。`db` を使うのは、読み取りの取引を張る `readTransaction.ts` の 1 か所だけ（`db.transaction`）。コードの検査のテスト（`tests/u7/server/structure.test.ts`）が、ファイルの文字を調べる（`prepare(`・`.exec(` の呼び出し、`SELECT`・`INSERT` などで始まる文字、`db.` の使用が `readTransaction.ts` だけであること）。`RegExp.exec` と区別するため、ESLint の規則にはしない（`SQL_TEMPLATE` の規則は、全体の設定が掛ける）。
- **10 進**: ESLint の区画（`eslint.config.js`）に `src/server/report/**/*.ts` を足す（`Number`・`parseFloat`・`parseInt`・単項 `+`・`.toNumber()` の禁止。u3〜u6 の区画の一覧に加える）。`decimal.js` は、`decimal.ts` だけが読み込む（`structure.test.ts` が確かめる）。画面の区画にも `src/web/report/**` を足す（`dangerouslySetInnerHTML` の禁止）。画面は、サーバーが返した文字を並べるだけで、10 進を計算しない（丸めも足し算もしない）。条件の欄の検査（基準・差の桁）は、10 進の文字のまま検査する u1・u3 の部品（`src/web/frame/inputChecks.ts` の `checkNumber`。`src/web/master/decimalText.ts`）を使う。
- **XSS**: 画面は、React の通常の出力だけを使う（`dangerouslySetInnerHTML` なし）。帳票の値（現場名・車番・施工者名・備考・配合の呼び方・警告の文）を、属性の `style`・`href`・`dangerouslySetInnerHTML` に入れない。属性に入るのは、定数の class 名・testid・数値のレイアウト値（ページの倍率・幅・位置。サーバーが決める数値だけ）。URL の `printCriteria` や宛先の値は、検査を通してから使い、検査前の文字を画面に出さない。`<script>`・`"><img onerror=…>` を含む架空の現場名・車番・備考を帳票に入れて、文字としてそのまま出る（HTML として解釈されない）ことを、部品のテストで確かめる。
- **印刷の用紙の指定**: `@page { size: A4 portrait; margin: 0 }`・`@page { size: A5 landscape; margin: 0 }` は、`paper.ts` の定数の文字だけ。`<style>` の中身に、入力・帳票の中身・query の値を、補間で入れない（`PaperStyle` は、2 つの定数のどちらかを、`kind` の名前で選ぶだけ）。部品のテストで、`<style>` の中身が定数と完全に等しく、帳票の値を含まないことを確かめる。

## 4. 応答・保存・ブラウザ側の扱い（NFR8.62）

- **`Cache-Control: no-store`**: u1 の `registerSecurityHeaders`（`onSend`）が、`/api` で始まるすべての応答に付ける（`src/server/http/headers.ts`）。u7 は、この見出しを足さない（重ねて付けない）。2 つの GET の応答（成功・0 件・誤り）に付いていることを、`inject` のテストで確かめる。
- **応答のスキーマ**: `responses` の 200 は `resultOf(z.unknown())`（本文の中身を実行時に検査しない。最大 16 MB の写し直しを避ける。T51）、失敗は `failureResultSchema`（400・401・404 など）。2 つの GET の状態は、単位量計量印字記録が 200・400・401・500、納入書が 200・400・401・404・500。内部の情報（スタックトレース・SQL・ファイルの場所）は、u1 の共通のエラー処理（`safeError`・`UNEXPECTED_MESSAGE`）が出さない。
- **例外の作り**: u7 が投げる例外（`ReportStageError`・`ReportReadError`。`errors.ts`）は、固定の文だけを持ち、元の例外を `cause` に持たない（元の例外の文には、`decimal.js` の入力の値が入りうる。pino の例外の書き出しは `cause` を辿る）。u1 の共通のエラー処理が `err` を記録するので、u7 の側で値を落としておく（`StoreError` と同じ作り。u3 の `storeError.ts`）。
- **保存しない**: 帳票を、サーバーのファイル・一時ファイル・データベースに書かない。PDF・画像・CSV を作らない。
- **画面側**: 帳票の中身（数値・車番・現場名・施工者名・配合の呼び方・警告の文）を、URL・`localStorage`・`sessionStorage`・Cookie に入れない（`localStorage` などの呼び出しがないこと）。URL に入れてよいのは、納入書の伝票のキーだけ（u5 が作る形）。単位量計量印字記録の条件は、URL に入れない（React の状態として持つ）。画面は、u1 の入口（`AuthGate`）の後ろに置く（`App.tsx` の `AuthGate` の中の経路）。未ログインのときは、`AuthGate` が `pathname + search` を戻り先として覚えるので、ログイン後に同じ経路（納入書のキーつき）に戻る（BR66.2）。
- **外部の通信**: 外部の文字・画像・スクリプト・フォントを読み込まない（CSP の `default-src 'self'` と同じ。フォントは、PC の日本語の等幅フォントを `font-family` の候補で指定するだけ）。印刷は `window.print()` だけ。

## 5. 記録に値を出さない（NFR8.63・NFR5.7）

- `report.read` の記録の項目は、操作・キー・結果・時間・件数・段階の名前・field の名前だけ（`observability-design.md` §1）。帳票の値を、記録の呼び出しに渡さない作り（`withReportLog` は、帳票の中身〔`Result` の `value`〕を受け取らず、`ReportMeasure`〔件数と時間だけ〕を受け取る）。
- `src/server/logger.ts` の `REDACT_PATHS` の名前の一覧に、次の 13 を足す（直下と `*.` つき）。念のための二重の保護。
  - 帳票の中身の名前 7 つ: `addressee`・`companyFactoryName`・`valueText`・`cells`・`rows`・`header`・`mixTable`
  - 基準の名前 6 つ: `cementThreshold`・`admixtureThreshold`・`waterThreshold`・`fineAggregateThreshold`・`coarseAggregateThreshold`・`chemicalThreshold`
  - すでにある名前（`vehicleNumber`・`companyName`・`factoryName`・`siteName`・`contractorName`・`mixName`・`remarks`・`settingValue`・`measuredValue`・`surfaceWaterRate`・`batchVolume`・`weighTime`・`lines`・`quantity`・`departureTime`）は、そのまま効く。
  - 確かめた: これらの名前（`rows`・`header`・`cells` など）を、u1〜u6 の記録の項目に使っている所はない（`src/server` を検索した。伏せて困る既存の記録はない）。
- u2 が返した `problems` の `message` は、決まった文だが、記録には出さず、`field` の名前だけを出す（NFR8.65）。
- テスト: 成功・0 件・入力の誤り・500 件超え・作れない伝票がある場合・想定外の失敗のそれぞれの記録の文字列に、架空の計量値・設定値・車番・現場名・施工者名・会社名・備考・配合の呼び方の値が含まれないこと。`REDACT_PATHS` に 13 の名前（直下と `*.` つき）があること。u2 の呼び出しを差し替えて、`decimal.js` の入力の値を含む例外を投げさせ、記録にその値が出ないこと。

## 6. 口を持たない・使うだけ

u7 は、削除の見張りを登録せず、自分の使用状況の口も持たない（`RouteDef` ではない公開の部品は、`createReportModule` だけ）。u3〜u6 の口は、読むだけで使う。u7 から呼ぶ口は、権限を確認しない（u7 の操作の `auth` が確認する）。u8（突き合わせ）は、HTTP の C8 を呼ぶ。

## 対象外

利用者ごとの帳票の閲覧制限・帳票の印字内容の改ざんの防止・電子署名・再発行の履歴・ブラウザの印刷の画面から先の保護（NFR8 の対象外のとおり）。

## Sources

- `security-requirements.md`。u1・u3・u5・u6 の `security-design.md`。`src/server/http/{routeDef,schemas,headers,errors}.ts`・`src/server/logger.ts`・`src/server/slip/slipKey.ts`・`src/server/plan/planKey.ts`・`src/server/master/{operationLog,storeError}.ts`・`src/web/frame/{inputChecks,enterMove}.ts`・`src/web/auth/AuthGate.tsx`。

## Assumptions & Open Questions

- query の検査を、Zod でなく u7 の関数にした（§2）。`RouteDef` に query の定義がなく、u1 を変えないため。OpenAPI には、2 つの操作の `summary` に、条件の項目の名前と `printCriteria`（省略は `true`）の説明を書く方針で確定とする（項目ごとの型・必須は出ない）。OpenAPI に query の項目を出したくなったら、u1 の `RouteDef` に `querystring` を足す変更が要る（今回は行わない）。[assumption]
- 出荷No の形の正規表現は、BR61.1 の記述（数字 3 桁、続けて「-」と数字 2 桁〔または 3 桁〕を 2 つまで）に合わせる。u5 の `findSlips` は、1〜3 桁・1〜2 桁・1〜3 桁を受け付けるので、u7 の形の検査を通った入力は、u5 でも受け付けられる（u7 の形のほうが狭い）。正規表現の細部（枝番の桁数）は、コード生成で、BR61.1 の例（`001-01-02`）と旧システムの文で確かめる。[assumption]
- 例外から元の例外を `cause` として持たせない（§4）ため、原因の調査には、`stage`（段階の名前）と元の例外の種類の名前（`safeError` が出す）しか残らない。値を出さないことを優先した。[assumption]
