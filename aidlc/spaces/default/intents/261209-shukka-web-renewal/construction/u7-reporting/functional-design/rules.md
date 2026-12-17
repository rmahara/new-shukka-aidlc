# 業務の規則 — u7-reporting

元になった資料: `stories.md`（US6.1・US6.2）、`legacy-investigation.md` §1.8・§1.9・§3.2〜§3.7・§4.1〜§4.5・§5.1（Q11・Q12・Q15）、`contract-summary.md`（C2・C3・C4・C5・C6・C8）、`requirements.md`（FR1.5・FR5.1〜FR5.6・FR6.1〜FR6.3・FR7.2・FR8.1・NFR1・NFR4・NFR9）、`mockups.md`（S-5・S-5a）、旧システムの帳票のコード（`TanniryoCalc*.cs`・`TanniryoJokenCheck.cs`・`TanniryoLayout.cs`・`TanniryoPrint*.cs`・`NonyushoData.cs`・`NonyushoLayout.cs`・`FrmTanniryoJoken.cs`・`Frm*Preview.cs`）。

規則の番号は、BR60〜BR66（u1 は BR1〜BR3、u2 は BR20〜BR27、u3 は BR10〜BR16、u4 は BR30〜BR36、u5 は BR40〜BR46、u6 は BR50〜BR55）。メッセージの文は、旧システムの文に合わせる。

u7 は、数値の計算を自分でしない。順算・判定・逆算・列の割り当て・納入書の計算項目・表示用の文字への直しは、すべて u2（C2）に頼む。u7 の仕事は、(1) 何を読み出すか、(2) u2 に何を渡し、結果をどの行・どの列に置くか、(3) 警告・ページ・見出し・固定の文字、(4) 画面と印刷。例外は、ビンごとの合計（バッチをまたぐ足し算だけ。BR63.2）で、これは u2 の判定の入力を作るための 10 進の足し算で、丸めを含まない。

読み出すだけで、書き込む表・削除の見張り・採番は、ない（BR60.2）。

```yaml
rules:
  - id: BR60.1
    statement: 帳票（単位量計量印字記録・納入書）の作成と表示は、ログインした利用者なら、管理者でも一般でもできる。
    category: authorization
    applies_to: GET /api/reports/unit-weighing、GET /api/reports/delivery-note/...
    trigger: 操作の受け付け
    logic: IF ログインしていない THEN unauthenticated にして、何もしない。IF ログインしている THEN 権限の種類は問わない（一般の利用者は、帳票を使える。FR7.2）。u1 の操作の定義の required を使う。合否判定基準・差の桁の保存は、管理者だけ（u3 の操作。BR61.3）。
    violation: unauthenticated（HTTP 401）。何も作らない。
    source: FR7.2、C1、C8

  - id: BR60.2
    statement: 帳票の作成（u7 の 2 つの GET）は、読むだけで、何も書かない。u7 は、表・削除の見張り・採番を持たない。帳票は、保存しない。
    category: policy
    applies_to: GET /api/reports/unit-weighing、GET /api/reports/delivery-note/...（u7 の 2 つの操作）
    trigger: 帳票の作成
    logic: 帳票の中身は、伝票（u5）・バッチ（u6）・予定の指示値（u4）・配合・契約・ビン・設定（u3）を読み出して、そのつど組み立てる。組み立てた結果を、データベースに書かない（再発行の履歴・出力済みの印も持たない）。同じ入力で、保存されたデータが同じなら、同じ帳票になる。ほかのユニットの値を変えない（読み出しの口は、読み取りだけ）。画面 S-5 が、管理者のときに、基準を保存するのは、u3 の既存の操作（PUT）を画面が別に呼ぶだけで、u7 の操作が書くのではない（BR61.3）。
    violation: 該当なし
    source: FR6.1、FR5.1、requirements.md の範囲外（再発行履歴・一括印刷）、C3、C4、C5、C6

  - id: BR60.3
    statement: 読み出しは、伝票の件数に比例せず、まとめて行う。サンプル全件（36 伝票）の帳票を 10 秒以内に作る。
    category: constraint
    applies_to: 帳票の作成の読み出し
    trigger: 単位量計量印字記録・納入書の作成
    logic: 単位量計量印字記録は、次の読み出しを、各 1 回だけ行う。伝票（C5 findSlips）・バッチと明細（C6 listBatchesOfSlips。伝票のキーの一覧を渡す）・予定の指示値（C4 getPlans。伝票から求めた予定のキーの一覧。重複は除く）・配合と契約（C3 getMixesAndContracts。配合番号・契約コードの一覧。重複は除く）・ビン（C3 listBins。使用中でないビンも含めて全部）・会社名（C3 getCompanySetting）・基準と差の桁（C3 getReportCriteria）。納入書は、伝票（C5 getSlip）・同じ予定の伝票（C5 listSlipsOfPlan）・配合と契約（C3 getMixesAndContracts）・ビン（C3 listBins）・会社名（C3 getCompanySetting）を、各 1 回読む。伝票ごと・バッチごとに、読み出しを繰り返さない（N+1 を作らない）。伝票ごとに行う u2 の計算は、メモリの中だけで、データベースを読まない。読み出しと組み立ては、同じ処理の中で続けて行い、途中に、ほかの更新が割り込まない読み出しの順にする（同じプログラムの中の同期の呼び出し）。
    violation: 該当なし（性能と一貫性の条件）。時間の確認は、サンプル全件で行う（NFR9）。
    source: AC6.1.7、NFR9、unit-of-work.md の U7 の実装の注意（N+1）、C3 getMixesAndContracts、C6

  - id: BR60.4
    statement: 1 件でも組み立てられない伝票があれば、帳票全体を失敗にして、部分的な帳票は返さない。
    category: constraint
    applies_to: 単位量計量印字記録・納入書の作成
    trigger: u2 が失敗（problems）を返したとき・想定外の失敗
    logic: IF u2 の計算が problems を返した（誤った入力。保存されたデータが、u2 の入力の約束から外れている場合）THEN 帳票全体を invalid_input にする。errors に、その伝票を示す文「出荷日 X の出荷No NNN-NN の伝票No N の帳票を作れませんでした。」と、u2 の field・message を、そのまま入れる（値は文に入れない）。IF 想定外の失敗 THEN unexpected にする（原因はログに残し、画面には詳細を出さない）。画面は「帳票を作れませんでした」と再試行を出す（BR66.1・BR66.2）。0 件は、失敗ではない（BR61.2）。
    violation: invalid_input（HTTP 400）または unexpected（HTTP 500）。何も返さない。
    source: FR5.6、interaction-spec.md §5（1 件でも作れないとき全体を失敗）、C2（problems を invalid_input に直す）、legacy-investigation.md §1.9（計算に失敗すると「帳票の作成に失敗しました。」を出して閉じる）

  - id: BR61.1
    statement: 単位量計量印字記録の出力条件（出荷日・出荷No）は、欄ごとの誤りをすべて集めて返す。メッセージは旧システムの文に合わせる。
    category: validation
    applies_to: GET /api/reports/unit-weighing の入力（画面でも、送る前に同じ検査をする）
    trigger: 作成の操作（ログインの確認のあと）
    logic: 前後の空白を除いてから検査する。出荷日の開始・終了（必須。yyyy-MM-dd の実在する日付。年は 2000〜2099。形の誤りの文は u1 の InputChecks の日付の文）。両方が正しいとき、開始が終了より後なら「出荷日の開始が終了より後になっています。」（field は shipDateFrom）。出荷No の開始・終了（空欄可。入力したときは 001・001-01・001-01-02 の形。数字 3 桁、続けて「-」と数字 2 桁（または 3 桁）を 2 つまで。誤りは「出荷No は 001、001-01、001-01-02 の形（出荷No、出荷No-枝番、出荷No-枝番-伝票No）で入力してください。」。field は shipNoFrom か shipNoTo）。両方入力して、形が正しいとき、開始と終了を、短い方の長さまでの文字で比べ（文字コード順）、開始が大きければ「出荷No の開始が終了より後になっています。」（例）開始「002-01」・終了「002」はエラーにしない）。形が正しくても、番号が範囲外（出荷No が 000、枝番が 00 や 100 以上、伝票No が 000）のときは、u7 が自分で判定し（u5 の findSlips の invalid_input は field を持たず、開始・終了のどちらか分からないため）、範囲外の端の欄（shipNoFrom か shipNoTo）の誤りにして、文は「出荷No は 001、001-01、001-01-02 の形（出荷No 1〜999、枝番 1〜99、伝票No 1〜999）で入力してください。」（u5 の文に合わせる）。u7 の検査を通った入力を渡した u5 が invalid_input を返したら、想定外（unexpected）にする。件数の上限）条件に合う伝票が 500 件を超えるときは、invalid_input（field は shipDateFrom）で「条件に合う出荷実績が 500 件を超えています。出荷日・出荷No の範囲を狭めてください。」にする（出荷日の範囲そのものには上限を置かない。500 は、サンプル 36 件の 10 秒の目安を超えない大きさの仮置き。C6 の読み方の 500 件の区切りと同じ [assumption]）。判定の順は、伝票 500 件 → バッチ 2000 件 → ページ 1000 の順。バッチの総数）バッチ（C6）を読んだ直後に、条件に合うバッチの総数が 2000 件を超えるときは、invalid_input（field は shipDateFrom）で「条件に合うバッチが 2000 件を超えています。出荷日・出荷No の範囲を狭めてください。」にする。ページ数）ページ分け（BR64.1）のあとに、帳票の全ページ数が 1000 ページを超えるときは、invalid_input（field は shipDateFrom）で「帳票のページ数が 1000 ページを超えています。出荷日・出荷No の範囲を狭めてください。」にする。2000 と 1000 は仮置き（同期処理で他の要求を止める時間を 8 秒まで、応答を 16 MB まで、印刷の準備を 1000 ページまでにするため。500 伝票 × 最大 99 バッチ × 13 行では保証できない）[assumption]。3 つの上限は、単位量計量印字記録の GET だけに適用し、納入書には適用しない。誤りが 1 つでもあれば、何も読まない。合否判定基準と差の桁の検査は、保存する u3 の操作が行う（画面は、送る前に、「合否判定基準（〈区分〉）は 0 以上の数値を入力してください。」「差の小数桁は 0～2 の整数を入力してください。」で調べる。BR61.3）。printCriteria は、true か false（省略は true）。
    violation: invalid_input（HTTP 400。field つき）。入力済みの内容は、画面で消さない。
    source: AC6.1.1、FR5.1、FR8.1、legacy-investigation.md §1.8（入力チェックの順序・文・短い方の長さまでの比べ方）、C5 findSlips

  - id: BR61.2
    statement: 対象の伝票は、出荷日の範囲と出荷No の範囲で集め、出荷日・出荷No・枝番・伝票No の順に並べる。0 件は、失敗ではなく、空の帳票として返す。
    category: policy
    applies_to: 対象の伝票の絞り込み
    trigger: 単位量計量印字記録の作成
    logic: u5 の findSlips（出荷日の範囲と出荷No の範囲。両端を含む。出荷No が空欄なら条件にしない。「002」は 002-xx-xx のすべて、「002-01」は 002-01-xx のすべて）で集める。並びは、出荷日・出荷No・枝番・伝票No の昇順（数値の順。旧システムの ORDER BY も数値の列で、同じ）。旧システムとの差は、出荷No の絞り込みだけ（旧は伝票のキーの文字の前方比較、新は 3 つ組の数値の範囲。伝票No が 100 以上のときだけ結果が違いうる。サンプルには現れない [assumption]）。条件に合う伝票が 0 件なら、ok で、slips が空、pageCount が 0、warnings が空の帳票を返す（0 件のときは、会社名・基準を読まないので、companyName は空の文字、differenceDigits は 0 とする。0 件の帳票の読み出しを、伝票の絞り込みの 1 回だけにするため。NFR9.22）。画面は、これを見て、「条件に合う出荷実績がありません。」を出し、プレビューを開かない。
    violation: 該当なし（0 件は成功）
    source: AC6.1.1、FR5.1、legacy-investigation.md §4.1、C5 findSlips

  - id: BR61.3
    statement: 管理者が「プレビュー」を押したときは、合否判定基準 6 つと差の桁を保存してから、帳票を作る。一般の利用者は保存しない。「合否判定基準を印字する」は、保存しない。
    category: policy
    applies_to: 画面 S-5 の「プレビュー」
    trigger: 「プレビュー」を押す
    logic: 手順は、(1) 画面で、出荷日・出荷No・基準 6 つ・差の桁を検査する（BR61.1 と同じ文）。誤りがあれば、欄を指して知らせ、何も送らない。(2) 管理者なら、PUT /api/settings/report-criteria（u3。管理者だけ）で、基準 6 つと差の桁を保存する。保存の失敗（invalid_input・forbidden など）は、欄ごとに知らせ、(3) へ進まない。(3) GET /api/reports/unit-weighing で、帳票を作る。保存は、(3) の結果（0 件・失敗）にかかわらず、(2) で済んでいる（0 件でも保存される。旧システムと同じ）。一般の利用者は、基準 6 つと差の桁の欄が見るだけで、(2) を行わず、保存済みの値で (3) を行う（FR7.2。サーバーでも、一般の保存は u3 が拒む）。「合否判定基準を印字する」は、GET の printCriteria に渡すだけで、保存しない（その回の帳票にだけ効く。一般の利用者も切り替えられる）。作成の操作そのもの（GET）は、何も保存しない（BR60.2）。切り替えたあとの反映は、「プレビュー」を押し直したとき（旧システムと同じ）。
    violation: 該当なし（検査の誤りは BR61.1・u3 の文）
    source: AC6.1.6、FR5.1、legacy-investigation.md §1.8・§5.1 Q12、contract-summary.md の C8 の注（保存してから作る）、AC1.2.5

  - id: BR61.4
    statement: 条件の初期値は、出荷日が実績の最小日〜最大日（なければ今日〜今日）、基準と差の桁が保存済みの値、「印字する」が ON、出荷No が空欄。
    category: policy
    applies_to: 画面 S-5 を開いたとき
    trigger: 画面を開く
    logic: 出荷日の初期値は、u5 の実績がある日の一覧（C5 listSlipDates。新しい順）の、最小（一覧の最後）〜最大（一覧の先頭）。実績が 1 件もなければ、今日〜今日（今日は、ブラウザの現地の日付 [assumption]）。基準 6 つと差の桁は、u3 の読み出し（GET /api/settings/report-criteria）の値（未設定のときの初期値は、u3 が決める。基準はすべて 0、差の桁は 0）。「合否判定基準を印字する」は ON。出荷No の開始・終了は空欄。初期値の読み出しの失敗は、「読み込めませんでした」と再読み込みにする（入力欄は、空のまま入力できる）。
    violation: 該当なし
    source: FR5.1、legacy-investigation.md §1.8（初期値）、C3 getReportCriteria、C5 listSlipDates

  - id: BR62.1
    statement: 列の割り当ては、u2 に頼む。渡すのは、使用中で区分が 1〜6 のビンだけで、配合で使うビンを先、動荷重だけにあるビンを後にして、u2 が詰める。
    category: calculation
    applies_to: 伝票ごとの列の割り当て
    trigger: 単位量計量印字記録の作成（伝票ごと）
    logic: 配合で使うビン ＝ その伝票の配合の行（MixBinLine）のうち、配合表単位量がある行のビン番号。動荷重のビン ＝ その伝票のバッチの明細にあるビン番号（明細の行は、設定値と計量値を必ず持つので、「値がある」ビンである。表面水率だけの行はない）。候補 ＝ 配合で使うビン ∪ 動荷重のビン。候補のうち、ビンマスタ（C3 listBins）にあり、使用中で、区分が 1〜6 のビンだけを、u2 の assignColumns に渡す。usedInMix は、配合で使うビンなら true。順算・判定・逆算には、assignColumns の placements に入ったビンだけを渡す（u2 の約束）。渡さなかったビン・unplaced のビンの値は、計・〔A〕〔B〕・判定に入れない（BR62.3 で警告する）。配合がない（見つからない）伝票は、配合で使うビンを持たない（動荷重のビンだけが後ろに詰まる）。
    violation: 該当なし（列に入らないビンは警告）。u2 が problems を返したときは BR60.4。
    source: AC6.1.2、FR5.2、legacy-investigation.md §3.4、C2 assignColumns

  - id: BR62.2
    statement: 帳票に出す列は、割り当てたビンの列だけ。列見出しは、区分と詰め順で決まり、ビンの材料名は使わない。
    category: policy
    applies_to: 帳票の列（ReportColumn）
    trigger: 帳票の組み立て
    logic: 列の並びは、セメント・混和材①②・水・細骨材①②③・粗骨材①②③・混和剤①②③の順（区分の順、区分の中は slot の順）のうち、ビンが入った列だけ（計の列は含めない）。列見出しの 1 段目 ＝ 区分名 ＋ 丸数字（①②③）。セメントと水（列が 1 つの区分）は丸数字を付けない。丸数字は、詰め順の番号（slot）で付け、ビンの番号やビンの数では決めない（例）細骨材が S1 と S3 の配合なら、細骨材① ＝ S1、細骨材② ＝ S3）。2 段目 ＝ ビン記号。区分名は、セメント・混和材・水・細骨材・粗骨材・混和剤。細骨材と粗骨材には、計の値（〔A〕〔B〕・差・基準・合否の骨材の結合セルに置く。BR63.2）があるが、計は列として出さない。列が 0 でも、帳票は作る（見出しと、列に頼らない行だけになる）。
    violation: 該当なし
    source: AC6.1.2、FR5.2、legacy-investigation.md §3.4（列見出し）、§4.2

  - id: BR62.3
    statement: 動荷重に値があるのに帳票に出さなかったビンは、計・〔A〕〔B〕・判定に入れず、警告として、画面に知らせる。
    category: policy
    applies_to: 単位量計量印字記録の警告
    trigger: 帳票の組み立て（伝票ごと）。表示の後に 1 回、まとめて出す
    logic: "伝票ごとに、その伝票のバッチの明細にあるビン番号のうち、placements に入らなかったビンを、小さい順に、次の 3 種に分けて警告にする。種類の順は、(1) 区分の列に入りきらない（u2 の unplaced）「ビン N（〈区分名〉）は〈区分名〉の列（K 列）に入りきらないため、帳票に出していません。」（K は区分の列数 セメント 1・混和材 2・水 1・細骨材 3・粗骨材 3・混和剤 3）、(2) 計量ビンマスタで未使用「ビン N（〈区分名〉）は計量ビンマスタで未使用のため、帳票に出していません。」、(3) 計量ビンマスタにない「ビン N は計量ビンマスタにないため、帳票に出していません。」。(2) の区分名は、ビンの区分が 1〜6 のときだけ付け、1〜6 でないとき（未使用のビンの区分は、u3 が 1〜6 に限っているので通常は現れない）は、旧システムの GetMei（範囲外は空）と同じく、「（〈区分名〉）」を省いた文「ビン N は計量ビンマスタで未使用のため、帳票に出していません。」にする。区分が 1〜6 でない使用中のビン（同じく通常は現れない）は、旧システムと同じく、警告を出さず、値は、列・計・〔A〕〔B〕・判定に入れない（「未使用」の偽の文は出さない）。旧システムとの差（意図した判断）として、(a) 旧システムは、配合のビンが区分の列に入りきらないときも、動荷重の値がなくても警告を出すが、u7 は、AC6.1.2 のとおり、動荷重の明細に値があるビンだけを警告する、(b) 「入りきらない」の警告の順は、旧システムはあふれた順、u7 はビン番号の小さい順 [assumption]。警告の 1 行は、行頭に「出荷日 出荷No NNN-NN の伝票No N: 」を付ける（例）「2026-12-01 出荷No 001-01 の伝票No 2: ビン 4（細骨材）は…」）。警告がなければ、warnings は空。画面は、プレビューを表示したあとに 1 回、「動荷重に値があるのに帳票に出していないビンがあります。そのビンの値は、計・〔A〕〔B〕・判定にも入れていません。」の下に、warnings を行ごとに出す。警告は、印刷しない。"
    violation: 該当なし（警告は失敗にしない）
    source: AC6.1.2、FR5.2、legacy-investigation.md §4.3

  - id: BR63.1
    statement: 順算は、バッチごとに u2 の順算（computeForward）に頼み、結果を、c〜m の行に置く。
    category: calculation
    applies_to: 順算の行（c 配合計画値〜m 設定値単位量）
    trigger: 帳票の組み立て（伝票ごと・バッチごと）
    logic: 入力は、バッチごとに、bins ＝ placements のビン（binNumber・category・decimalPlaces・instructionValue・surfaceWaterRate）、volumeSurcharge ＝ 配合の容積割増（配合がなければ空欄）、batchVolume ＝ バッチの練量。instructionValue（出荷指示配合値）は、その伝票の予定（出荷日・出荷No・枝番）の指示値（C4）があればそれ、なければ配合表単位量。ただし、配合の行がないビン（動荷重だけにあるビン）は空欄（配合計画値も空欄）。surfaceWaterRate は、骨材（区分 4・5）のビンで、そのバッチの明細に表面水率があればその値、なければ空欄（u2 が 0 として扱う）。骨材でないビンは、空欄。行は、非バッチ行の c（配合計画値 ＝ 配合表単位量）と d（出荷指示配合値 ＝ instructionValue）、バッチ行の e 容積保証・f 丸め・g 表面水補正（%）・h 表面水補正値・i 表面水補正・j 容量変更・k 設定値・m 設定値単位量（u2 の volumeGuaranteed・rounded・（g は明細の表面水率そのもの）・surfaceWaterCorrection・surfaceWaterCorrected・capacityChanged・settingValue・settingUnitQuantity）。バッチ行は、バッチ数の小さい順で、バッチごとに 1 行。e・f は、バッチによらず同じ値を、全バッチの行に出す。容積割増・練量が 0 以下や空欄のときの空欄は、u2 の結果のまま（u7 は補わない）。c・d は、容積割増・練量によらず、値があれば出す。
    violation: 該当なし（u2 の失敗は BR60.4）
    source: AC6.1.3、FR5.3、legacy-investigation.md §3.5・§4.2、C2 computeForward、C4 getPlans

  - id: BR63.2
    statement: 判定は、ビンごとの設定値の合計・計量値の合計を作って u2 の判定（judge）に頼み、〔A〕・計量値・〔B〕・差・基準・合否の行に置く。
    category: calculation
    applies_to: 判定の行（〔A〕・n・p・〔B〕・差・合否判定基準・合否判定）
    trigger: 帳票の組み立て（伝票ごと）
    logic: 入力は、bins ＝ placements のビン（binNumber・category・decimalPlaces・settingTotal・measuredTotal）、quantity ＝ 伝票の製造量（練量の合計ではない）、volumeSurcharge ＝ 配合の容積割増、criteria ＝ 基準（区分 1 セメント・2 混和材・3 水・4 細骨材・5 粗骨材・6 混和剤 に、保存済みの cementThreshold・admixtureThreshold・waterThreshold・fineAggregateThreshold・coarseAggregateThreshold・chemicalThreshold）と差の桁。settingTotal・measuredTotal は、そのビンの、全バッチの設定値・計量値の 10 進の足し算（そのビンの明細が 1 つもなければ空欄。丸めない）。行は、〔A〕（targetUnitQuantity。非バッチ行）、n 計量値（バッチ行。明細の計量値そのもの）、p 運搬車1台分計量値計（非バッチ行。measuredTotal）、〔B〕（averageUnitQuantity）、差（difference）、合否判定基準（criterion。printCriteria が true のときだけ）、合否判定（verdict）。骨材（細骨材・粗骨材）の〔A〕〔B〕・差・基準・合否の行は、区分ごとに列を結合し（merged）、結合範囲の最初の列に、u2 の aggregates（計）の値を入れ、ほかの列は空の文字にする。骨材以外の列は、perBin の値。差・基準・合否は、差が出た列（passed が空欄でない列）にだけ値を入れる（A が空欄または 0、B が空欄のときは、3 行とも空）。合否は、true が「合格」、false が「不合格」。不合格の列の位置を failedCells に入れ、太字と枠で示す（BR66.3）。差の表記は、正の値に「+」を付け、「%」を添える（0 は「0%」、桁があれば「0.0%」。負は「-1%」）。基準の表記は、「±」＋基準（末尾の 0 を付けない。35 は「35」、2.50 は「2.5」）＋「%」。
    violation: 該当なし
    source: AC6.1.4、AC6.1.6、FR5.4、legacy-investigation.md §3.6・§4.2（行・表記）、C2 judge、C3 getReportCriteria

  - id: BR63.3
    statement: 逆算は、バッチごとの計量値を u2 の逆算（computeBackward）に頼み、q〜w の行に置く。
    category: calculation
    applies_to: 逆算の行（q 容量変更〜w 逆算した配合値）
    trigger: 帳票の組み立て（伝票ごと）
    logic: 入力は、bins ＝ placements のビン（binNumber・category・decimalPlaces）、batches ＝ バッチ数の順の、バッチごとの { batchVolume、measured ＝ placements のビンの明細の { binNumber・value（計量値）・surfaceWaterRate（骨材だけ。なければ空欄）} }、volumeSurcharge ＝ 配合の容積割増。placements に入らなかったビンの明細は、渡さない。行は、バッチ行の q 容量変更・r 表面水補正値・s 表面水補正・t 丸め・u 容積保証・v 丸め（u2 の capacityChanged・surfaceWaterCorrection・surfaceWaterCorrected・rounded・volumeGuaranteed・roundedGuaranteed）と、非バッチ行の w 逆算した配合値〔単位量〕（backwardMixValues）。u2 の perBatch の位置（batchIndex）は、渡した batches の順に結ぶ。容積割増・練量による空欄は、u2 の結果のまま。
    violation: 該当なし
    source: AC6.1.5、FR5.5、legacy-investigation.md §3.7・§4.2、C2 computeBackward

  - id: BR63.4
    statement: 表に出す数値は、行ごとに決まった桁で、もう一度丸めた固定桁の文字にする。桁が 0〜4 のものは u2 の formatDecimal、KETA ＋ 1 の桁（最大 5）のものは u7 の表示用の丸めを使う。空欄は空の文字、-0 は 0。
    category: calculation
    applies_to: 単位量計量印字記録の表のすべての数値のセル、ヘッダーの数値
    trigger: 帳票の組み立て
    logic: 桁は、c・d・f・k・t・v・w・n・p がそのビンの小数桁（KETA）、m・〔A〕・〔B〕が KETA ＋ 1、e・h・i・j・q・r・s・u が 4、g（表面水率）が 1、差が「差の桁」（0〜2）。骨材の結合セルの計は、その区分の最初の列（slot 1）のビンの KETA（〔A〕〔B〕は KETA ＋ 1）。ヘッダーは、製造量が小数 2 桁、容積割増が小数 3 桁、練量（j の見出しの右）が小数 2 桁。丸めは、0 から遠ざかる向き。桁区切りを付けない。末尾の 0 を残す。値が空欄なら、空の文字。表示のための丸め直しは、保存しない（u2 の返した値は、丸めない値を含むので、表示の桁でもう一度丸める）。桁の上限の扱い）u2 の formatDecimal は、桁が 0〜4 の整数でないと失敗し、u3 は計量値の小数桁を 0〜4 まで登録させるので、小数桁 4 のビンの KETA ＋ 1 は 5 になり、formatDecimal に渡すと帳票全体が失敗する（BR60.4）。そこで、(1) u2 が丸めた固定桁の文字で返す値（順算の f・k、判定のビンごとの〔A〕〔B〕、逆算の t・v・w、差）は、すでに表示の桁なので、そのまま使う（丸め直さない。ビンごとの〔A〕〔B〕は KETA ＋ 1 桁の文字で返る）。(2) 桁が 0〜4 の行（e・h・i・j・q・r・s・u の 4 桁、g の 1 桁、c・d・n・p の KETA、ヘッダーの製造量・容積割増・練量）は、formatDecimal に渡す。(3) KETA ＋ 1 の桁を丸め直す必要がある値（順算の m 設定値単位量、判定の骨材の計の〔A〕〔B〕。どちらも u2 は丸めない値で返す）は、u7 の表示用の丸め（10 進の文字を、0 から遠ざかる向きで、指定の桁（0〜5）の固定桁の文字にし、-0 は 0 にする。u2 の formatDecimal と同じ規則で、桁の上限だけが 5）で出す。これは、u7 が数値を計算しない原則の、足し算（BR63.2）に続く 2 つ目の例外で、新しい式は持たず、表示のための丸めだけである。u2 の formatDecimal の桁を 0〜5 に広げる案もあるが、u2 は作成済みなので、変更せず、u7 に置く（広げたら、u7 の丸めを formatDecimal に戻せる）。formatDecimal の戻りは、C2 の契約の記述（出力は string）と違い、実装は CalculationOutcome\<string\>（ok と value、または problems）を返す。u7 は、ok のときの value を使い、失敗（problems）は BR60.4 に落とす。検証）小数桁 4 のビンが入る帳票でも失敗しないこと（m・〔A〕〔B〕が 5 桁で出ること）を、AC6.1.3・AC6.1.4 の確認に含める（サンプルの桁が小さくても通るため、突き合わせでは見つからない）。見出しの省略は、バッチごとの行のブロック（同じ種類の連続した行）の 2 行目以降で、見出しを空の文字にする（単位・バッチ数・j と q の「(練量m3)」は全行に出す）。見出しには、記号（c〜w）を付け、e と u の見出しに容積割増を入れる（例）「e 容積保証（1.015）」。配合がなければ「容積保証」だけ）。
    violation: 該当なし
    source: AC6.1.3、AC6.1.4、AC6.1.5、FR5.6、NFR1、legacy-investigation.md §3.2（FormatSuchi・-0）、§4.2（桁・見出し）、C2 formatDecimal

  - id: BR63.5
    statement: タイトル・ヘッダー 4 行・計算式の説明は、旧システムの文と並びのとおりにする。
    category: policy
    applies_to: 単位量計量印字記録のタイトル・ヘッダー・計算式
    trigger: 帳票の組み立て
    logic: タイトルは中央に「単位量計量印字記録」。2 ページ目以降（伝票の中で）は「単位量計量印字記録（つづき）」（BR64.1）。右上に「P. n」（印刷全体の通し番号）と会社名（C3 getCompanySetting の会社名。未設定なら空）。ヘッダーは 4 行 12 項目。0 行目は、出荷日付（yyyy/MM/dd。範囲 0〜0.25）・施工者名（0.25〜0.75）・配合番号（0.75〜1）、1 行目は、出荷No（「NNN-NN」＝ 出荷No と枝番。0 埋めは、3 桁・2 桁）・現 場 名・呼 び 方（配合の呼び方）、2 行目は、伝票No（伝票No の数字）・車    番・製 造 量（小数 2 桁）・容積割増（小数 3 桁）、3 行目は、発 時 刻（0.25〜0.5）・時    刻（0.5〜1。バッチごとの計量時刻を、バッチ数の順に、空白 2 つでつなぐ）。契約・配合が見つからないとき、施工者名・現場名・配合番号以外の配合の項目は、空の文字（失敗にしない。旧システムと同じ）。計算式の説明は、固定の 22 行（c〜w の式。functional-spec.md の表。旧システムの文のまま）を、表の下に 2 列に分けて並べる。ヘッダーの項目名は、旧システムの項目名（空白を含む）のまま。
    violation: 該当なし
    source: AC6.1.1、FR5.6、legacy-investigation.md §4.2（ヘッダー・計算式・つづき）

  - id: BR64.1
    statement: ページは、A4 縦の紙面の高さから決め、1 つの伝票は 1 ページ以上。行の高さを 0.8 倍まで縮め、ブロック単位で次のページに送り、計算式は、表の下に入らなければ次のページに置く。
    category: calculation
    applies_to: SlipSheet.pages（ページの分け方）
    trigger: 帳票の組み立て（伝票ごと）。printCriteria の値を反映した行で決める
    logic: 長さは、旧システムの単位（1/100 インチ）。紙は 827 × 1169、余白は左右 40・上下 35、タイトルの帯 36、ヘッダー 4 行 × 16 ＋ 6、列見出し 30。表の領域は、上端 171 から下端 1134（空き 963）。行の標準の高さ 13.5。縮小の倍率 s は、行数 n（printCriteria を反映した全行）について、n × 13.5 ≤ 963 なら 1、そうでなければ max(0.8, 963 ÷ (n × 13.5))。行の高さは 13.5 × s。ブロックは、同じ種類の連続したバッチ行 ＝ 1 ブロック、差・合否判定基準・合否判定の 3 行 ＝ 1 ブロック、ほかの行（c・d・〔A〕・p・〔B〕・w）は 1 行ずつ。置き方は、上から順に、ブロックがページの残りに入るなら置き、入らなければ（ページの先頭でないとき）次のページの先頭から置く。1 ページに入らないほど大きいブロックも、ページの先頭でなければ、まず次のページの先頭から置き（旧システムと同じ）、それでも入らないときだけ、ページの下端まで置いて次のページに続ける（実際に届くのは、バッチ 89 以上で、現実的でない）。計算式は、高さが 見出し 14 ＋ 11 行 × 11（22 行を 2 列）＝ 135。表の最後の行の下端 ＋ 8 ＋ 135 が下端 1134 以内なら、最後の表のページの下に置く（showFormula）。入らなければ、次のページ（行なしのページ）に、列見出しの上端（紙の上から 141。旧システムの MakeShiki の pageTop）から置く（表の領域の上端 171 ではない）。計算式は、見出し「計算式」の下に、説明を上から順に 2 列に分け、1 列目に 1〜11 行目、2 列目に 12〜22 行目を置く。1 伝票のページ数 ＝ max(表のページ数, 計算式のページ数)。pageInSlip が 2 以上のページは、タイトルに「（つづき）」を付ける。pageNo は、全伝票をまたぐ通し番号（1 から）。UnitWeighingReport.pageCount は、全伝票のページ数の合計。目安）行数 n ＝ 8 ＋ 15 × バッチ数 ＋（基準の行を出すなら 1）。バッチ 3 つまでは 1 ページ、4 つ以上は計算式が次のページになり 2 ページ以上（検算は、コード生成のテストで行う）。
    violation: 該当なし
    source: AC6.1.1、AC6.1.7、FR5.6、legacy-investigation.md §4.2（用紙・縮小・ページ）、TanniryoLayout.cs（MakeGyoIchi・MakeShiki）

  - id: BR64.2
    statement: 表示は、紙面の形（A4 縦・A5 横）のまま拡大・縮小し、印刷はブラウザの印刷機能で行う。専用の PDF ボタンは付けない。
    category: policy
    applies_to: S-5・S-5a のプレビューと印刷
    trigger: 拡大率の切り替え・ページ送り・印刷
    logic: 拡大率は、全体表示・50%・75%・100%・150%・200%（既定は全体表示。全体表示は、プレビューの枠の幅に紙面を合わせる）。紙面の縦横の比は変えない。ページ送りは、S-5 だけで、「前へ」「次へ」と「n / 全ページ」。先頭で「前へ」、末尾で「次へ」は押せない。納入書は 1 ページで、ページ送りを置かない。印刷は、ブラウザの印刷機能を開く（window.print 相当）。印刷される範囲は、帳票の全ページ（表示中のページだけではない）。用紙は、単位量計量印字記録が A4 縦、納入書が A5 横（印刷の用紙指定）。印刷では、拡大率を無視し、紙面を等倍で出す。画面の枠（ボタン・条件・警告・メニュー）は、印刷に出さない。「印刷」は、帳票ができたときだけ押せる。専用の「PDF出力」は置かない（ブラウザの印刷から PDF を選ぶのは、ブラウザ側の機能で、保証しない）。紙面は、画像でなく、文字と表で作る。文字の幅の見積り・縮小（旧システムの等幅フォントの規則）と、紙面の位置の mm 単位の一致は、数値・行・列・ページの分けの一致より優先しない（近似。functional-spec.md の前提）。
    violation: 該当なし
    source: AC6.1.7、AC6.2.5、FR5.6、FR6.3、Q6、interaction-spec.md §6、accessibility-checklist.md（A-13）、requirements.md の Open question 4

  - id: BR65.1
    statement: 納入書は、選んだ 1 つの伝票だけについて、保存された値から組み立てる。伝票がなければ、not_found にする。
    category: validation
    applies_to: GET /api/reports/delivery-note/{shipDate}/{shipNo}/{branchNo}/{slipNo}
    trigger: 納入書の作成（ログインの確認のあと）
    logic: 宛先の伝票のキーを検査する（出荷日は yyyy-MM-dd の実在する日付で年 2000〜2099、出荷No 1〜999、枝番 1〜99、伝票No 1〜999。u5 の parseSlipKey と同じ形）。形が正しくなければ invalid_input。伝票（C5 getSlip）がなければ not_found（文は「出荷日 X の出荷No NNN-NN の伝票No N がありません（ほかの利用者が削除したかもしれません）。」。u5 の文のとおり。HTTP 404）。契約・配合（C3 getMixesAndContracts）・ビン（C3 listBins）・会社名（C3 getCompanySetting）・同じ予定の伝票（C5 listSlipsOfPlan）を、1 回ずつ読む（BR60.3）。契約・配合が見つからなくても、失敗にせず、その項目を空の文字で作る（旧システムと同じ）。
    violation: invalid_input（HTTP 400）。not_found（HTTP 404）。
    source: AC6.2.1、FR6.1、legacy-investigation.md §4.4（データ源）、C5 getSlip

  - id: BR65.2
    statement: 納入書の印字項目は、旧システムの項目と書式のとおりに組み立てる。
    category: policy
    applies_to: DeliveryNote の項目
    trigger: 納入書の組み立て
    logic: "No.＝ 伝票No の数字。納入年月日 ＝ 出荷日を yyyy年M月d日（月日はゼロ埋めなし）。宛先 ＝ 施工者名 ＋ 半角空白 ＋「殿」（施工者名が空でも付ける）。製造会社名・工場名 ＝ 会社名と工場名を全角空白でつなぐ（どちらかが空ならもう一方だけ。両方空なら空）。納入場所 ＝ 現場名。運搬車番号 ＝ 車番。納入時刻の発 ＝ 発時刻、着 ＝ 空欄（現場で手書き）。納入容積 ＝ 製造量（小数 2 桁）。呼び強度・スランプ・粗骨材の最大寸法 ＝ 配合マスタの値をそのまま（ない値は空の文字）。細骨材率 ＝ 配合マスタの値を小数 1 桁（u2 の formatDecimal。ない値は空の文字）。スラッジ固形分率 ＝ 常に空欄。備考 ＝ 1 行目は固定文字「配合の種別: 標準配合」、2 行目は配合マスタの備考。荷受職員認印・出荷係の押印の枠を、右下に置く（枠だけ。印は押さない）。"
    violation: 該当なし
    source: AC6.2.1、FR6.1、legacy-investigation.md §4.4（印字項目）

  - id: BR65.3
    statement: 累計と、コンクリート・セメントの種類による記号は、u2 の納入書の計算（computeDeliveryNoteItems）に頼む。
    category: calculation
    applies_to: 累計・呼び方の記号
    trigger: 納入書の組み立て
    logic: u2 に渡すのは、targetSlipKey ＝ 納入書の伝票のキーの文字（u5 の formatSlipKey）、slips ＝ 同じ予定（出荷日・出荷No・枝番）の全伝票（対象を含む。C5 listSlipsOfPlan）の { slipKey・quantity（製造量）・departureTime（発時刻）・runningCount }、mixName ＝ 配合の呼び方、mixTableValues（BR65.4）。runningCount には、伝票No を渡す（旧システムの累計台数は伝票No と同じ値。当日伝票累計台数ではない）。累計は、同じ予定の伝票を、発時刻（文字の昇順）・同時刻は伝票No の順に並べ、先頭から対象の伝票までの製造量の合計（小数 2 桁）。対象の伝票が一覧にないときは空欄。u2 は slips を 200 件までしか受けないので、同じ予定の伝票が 200 件を超えるときは、納入書を invalid_input にし、「同じ予定の伝票が 200 件を超えるため、累計を出せません。」とする（伝票No の上限は 999 だが、1 つの予定に 200 台を超える運用は想定しない [assumption]）。同じ契約で配合が違う予定は、別の累計になる（要件の前提）。記号は、呼び方を半角空白・全角空白・タブで語に分け、最初の語がコンクリートの種類による記号、語が 3 つ以上のとき最後の語がセメントの種類による記号（それ以外は空）。例）「普通 21-15-20 N」は、「普通」と「N」。例）発時刻 08:00（製造量 4.00）と 08:30（製造量 3.50）の 2 台目の累計は 7.50。
    violation: 該当なし（u2 の失敗は BR60.4）
    source: AC6.2.2、AC6.2.3、FR6.2、Q15、legacy-investigation.md §4.4（累計・呼び方）、C2 computeDeliveryNoteItems、C5 listSlipsOfPlan

  - id: BR65.4
    statement: 配合表 13 列と水セメント比・水結合材比は、配合計画値（配合表単位量）から、u2 の納入書の計算で作る。
    category: calculation
    applies_to: 納入書の配合表・各比
    trigger: 納入書の組み立て
    logic: mixTableValues ＝ その伝票の配合の行のうち、配合表単位量がある行で、そのビンが使用中・区分 1〜6 のもの（{ binNumber・category・tableUnitQuantity・decimalPlaces（ビンの小数桁）}）。納入書の配合表には、動荷重だけにあるビンを足さない（配合のビンだけ。旧システムと同じ）。u2 が、ビンを区分ごとにビン番号の小さい順に ①②③ へ詰め（列数を超えるビンは載せない。警告は出さない）、displayText（ビンの小数桁の固定桁の文字）・水セメント比（Round(水÷セメント×100, 1)。水が空欄、セメントが空欄または 0 のとき空欄）・水結合材比（Round(水÷(セメント＋混和材①②の合計)×100, 1)。混和材がない、または水が空欄のとき空欄）を返す。u7 は、固定の 13 列（セメント・混和材①②・水・細骨材①②③・粗骨材①②③・混和剤①②③。見出しは、区分名＋丸数字。セメント・水は丸数字なし）に、(category, slot) で置く。ビンのない列は、見出しを出し、値は空の文字にする。値は、配合計画値であり、出荷指示配合値ではない。
    violation: 該当なし
    source: AC6.2.4、FR6.1、FR6.2、legacy-investigation.md §3.4・§4.4（配合表・比）、C2 computeDeliveryNoteItems

  - id: BR66.1
    statement: 画面 S-5 は、条件を入れて「プレビュー」を押すと、帳票を作って表示する。一般の利用者は基準と差の桁を変えられない。
    category: policy
    applies_to: 画面 S-5 単位量計量印字記録
    trigger: 画面を開く・「プレビュー」・「印刷」・拡大率・ページ送り
    logic: 欄は、出荷日（開始〜終了）・出荷No（開始〜終了。空欄可。入力例 001・001-01・001-01-02）・合否判定基準 6 つ（セメント・混和材・水・細骨材・粗骨材・混和剤。0 以上の小数）・差の桁（0〜2）・「合否判定基準を印字する」・ボタン「プレビュー」「印刷」・「メニューへ」。基準 6 つと差の桁は、管理者は入力できる。一般の利用者は、見るだけ（保存済みの値を表示。AC1.2.5 と同じ扱い）。「プレビュー」を押すと、BR61.3 の手順で作る。作成中は「作成中」を出し、「プレビュー」を押せなくする（二重の送信を防ぐ。u1 の仕組み）。0 件は「条件に合う出荷実績がありません。」を出し、プレビューを開かない（前に開いていたプレビューは閉じる [assumption]）。成功したら、先頭のページを表示し、拡大率は全体表示。警告があれば、表示のあとに 1 回出す（BR62.3）。失敗は「帳票を作れませんでした」と再試行（もう一度「プレビュー」を押せる）を出す。欄の誤りは、欄の下に、文字と枠で出す（入力済みの内容は消さない）。「印刷」は、プレビューがあるときだけ押せる（BR64.2）。Enter は、欄を順に進み、最後の入力欄では「プレビュー」のボタンへフォーカスを移す（押すのは、利用者がもう一度 Enter を押したとき。u1 の Enter の動きで、フォーカスを移すだけ）。
    violation: 該当なし
    source: AC6.1.1、AC6.1.6、mockups.md（S-5・画面ごとの状態）、interaction-spec.md §5・§6・§7

  - id: BR66.2
    statement: 画面 S-5a は、出荷実績の「納入書」ボタンが渡す伝票のキーで開き、納入書を 1 枚表示する。
    category: policy
    applies_to: 画面 S-5a 納入書、出荷実績（u5）からの経路
    trigger: /reports/delivery-note?shipDate=…&shipNo=…&branchNo=…&slipNo=… を開く
    logic: 経路は、u5 が作る形（出荷日 yyyy-MM-dd・出荷No・枝番・伝票No を、数字のまま、検索の項目に入れる）で、u1 の入口の確認（ログイン）の後ろに置く（未ログインなら、ログイン後に、同じ経路に戻る）。4 つの項目がそろわない・形が正しくないとき、サーバーを呼ばず、「納入書を出す伝票が指定されていません。出荷実績の画面で伝票を選んで「納入書」を押してください。」と「出荷実績へ戻る」を出す。形が正しければ、納入書を読み、作成中は「作成中」を出す。成功したら、納入書を表示し（A5 横・1 ページ。拡大率は全体表示）、「印刷」を押せる。伝票がなければ（not_found）、その文と「出荷実績へ戻る」を出す。失敗は「納入書を作れませんでした」と再試行を出す。「出荷実績へ戻る」は、出荷実績の画面（/slips）へ移る（u5 の画面は日付を受けないので、表示は実績がある最新の日になる [assumption]）。メニューには、納入書のボタンを置かない（伝票を選んで開くため）。
    violation: 該当なし
    source: AC6.2.1、AC6.2.5、AC4.2.5（u5 のボタン）、mockups.md（S-5a）、C8、u5 の deliveryNote 経路

  - id: BR66.3
    statement: 帳票の画面は、キーボードだけで操作でき、不合格を色だけで示さず、狭い画面でも崩れない。
    category: policy
    applies_to: S-5・S-5a の表示
    trigger: 表示・操作
    logic: ボタン・拡大率の選択・ページ送り・入力欄は、すべて、キーボード（Tab・Enter）で操作できる。不合格のセルは、太字と枠（文字の周りの枠）で示し、色には頼らない（白黒印刷でも分かる）。表は、見出しの行・列を、見出しの印（th）にする。帳票の紙面は、画像でなく文字と表。状態（作成中・0 件・失敗・警告）は、画面ごとに別の表示にして、文字で示す。幅 360px 以上 1024px 未満では、条件の欄を縦 1 列にし、紙面のプレビューの枠を横にスクロールできるようにする（ほかの部分は横スクロールなし）。
    violation: 該当なし
    source: NFR3、NFR4、AC7.1・AC7.2（共通の枠）、accessibility-checklist.md（A-1・A-11・A-13）、design-system-mapping.md
```

## 規則の一覧（要約）

| ID | 内容 | 種類 |
|---|---|---|
| BR60.1 | 一般の利用者も、帳票を使える（ログインは必要） | authorization |
| BR60.2 | 読むだけ。表・見張り・採番なし。帳票は保存しない | policy |
| BR60.3 | 読み出しはまとめて（伝票の件数に比例しない）。36 伝票を 10 秒以内に | constraint |
| BR60.4 | 1 件でも作れなければ全体を失敗に | constraint |
| BR61.1 | 出力条件（出荷日・出荷No）の検査 | validation |
| BR61.2 | 対象の伝票の集め方・並び。0 件は空の帳票 | policy |
| BR61.3 | 管理者の「プレビュー」で基準を保存。「印字する」は保存しない | policy |
| BR61.4 | 条件の初期値 | policy |
| BR62.1 | 列の割り当て（u2）。渡すビンの決め方 | calculation |
| BR62.2 | 帳票に出す列と見出し | policy |
| BR62.3 | 帳票に出さなかったビンの警告 | policy |
| BR63.1 | 順算（c〜m の行） | calculation |
| BR63.2 | 判定（〔A〕・n・p・〔B〕・差・基準・合否） | calculation |
| BR63.3 | 逆算（q〜w の行） | calculation |
| BR63.4 | 表示の桁・丸め直し・見出しの省略 | calculation |
| BR63.5 | タイトル・ヘッダー・計算式 | policy |
| BR64.1 | ページの分け方（A4 縦。縮小 0.8・ブロック・計算式・つづき） | calculation |
| BR64.2 | 拡大率・ページ送り・ブラウザの印刷。PDF ボタンなし | policy |
| BR65.1 | 納入書の対象と読み出し。伝票がなければ not_found | validation |
| BR65.2 | 納入書の印字項目 | policy |
| BR65.3 | 累計・種類の記号（u2） | calculation |
| BR65.4 | 配合表 13 列・水セメント比・水結合材比（u2） | calculation |
| BR66.1 | 画面 S-5 の動き | policy |
| BR66.2 | 画面 S-5a と、出荷実績からの経路 | policy |
| BR66.3 | キーボード・不合格の示し方・狭い画面 | policy |
