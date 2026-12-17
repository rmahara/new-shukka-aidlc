export interface MenuItem {
  readonly id: string;
  /** 旧アプリの用語。 */
  readonly label: string;
  /** 開く場所。後のユニット（u3〜u7）の画面が、この場所に置かれる。 */
  readonly path: string;
}

export interface MenuGroup {
  readonly title: string;
  readonly items: readonly MenuItem[];
}

/**
 * S-1 メニューの項目（functional-spec の S-1。BR3.12）。一般の利用者にも、マスタと会社名・工場名を出す
 * （見るだけ。BR2.3）ので、権限による出し分けはない。納入書は、ここにボタンを置かない。
 */
export const MENU_GROUPS: readonly MenuGroup[] = [
  {
    title: 'マスタ',
    items: [
      { id: 'contracts', label: '契約マスタ（現場情報）', path: '/masters/contracts' },
      { id: 'mixes', label: '配合情報', path: '/masters/mixes' },
      { id: 'bins', label: '計量ビンマスタ', path: '/masters/bins' },
      { id: 'company', label: '会社名・工場名', path: '/settings/company' },
    ],
  },
  {
    title: '出荷',
    items: [
      { id: 'plans', label: '出荷予定', path: '/plans' },
      { id: 'slips', label: '出荷実績', path: '/slips' },
      { id: 'batches', label: '動荷重（表面水含む）', path: '/batches' },
    ],
  },
  {
    title: '帳票',
    items: [{ id: 'unit-weighing', label: '単位量計量印字記録', path: '/reports/unit-weighing' }],
  },
];
