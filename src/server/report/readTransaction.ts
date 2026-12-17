import type { Db } from '../db/database.ts';

// 読み出しをまとめる取引。u7 で db を使う唯一のファイル（structure.test.ts が確かめる）。
// 取引の中では、u3〜u6 の読み出しの口だけを呼ぶ（SQL は書かない。BR60.3）。
// 読む取引（BEGIN）は、最初に読んだ時点の一貫した状態を、取引の終わりまで見る（WAL）。

export function readInSnapshot<T>(db: Db, work: () => T): T {
  return db.transaction(work)();
}
