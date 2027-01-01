// アップデートのお知らせ。新しいものを先頭に足す(date は 'YYYY-MM-DD'、同じ日に2つ出すなら '2027-01-01b' のように変える)。
// 最後に見たお知らせの date を端末に覚えておき、それより新しいものがあるときだけ「使い方」の横に小さな印を出す
export interface Update {
  date: string;
  title: string;
  items: string[];
}

export const UPDATES: Update[] = [
  {
    date: '2027-01-01b',
    title: 'やり直しの回数で理解度の変わり方を分けた',
    items: [
      '途中で1回だけやり直した単語は、最後に正解すれば Lv3 までは1つ上がる。',
      '2回以上やり直した単語は上がらない（Lv0 だけは1つ上がる）。Lv3 から上では下がる。',
      '結果の画面に、2回以上やり直した単語は「やり直し×回数」と出る。',
    ],
  },
  {
    date: '2027-01-01',
    title: '理解度が上がりやすくなった',
    items: [
      '最初の段階が上がりやすくなった。途中で1回間違えても、最後に正解すれば「学習中」のうちは理解度が1つ上がる。',
      '「学習中」の単語は半日後にもう一度出るので、その日のうちに次の段階へ進める。',
      '「ほぼ定着」から上は、裏を見ての正解では上がらない。表のまま正解したときだけ上がるので、「定着」は簡単には取れない。',
      'これまでの理解度はそのまま引き継いでいる。',
    ],
  },
  {
    date: '2026-12-27',
    title: '最近の主な更新',
    items: [
      '今日の目標のセット数を、1〜10セットから自分で決められるようになった。',
      'カードが出ると発音が1回流れるようになった（「学習を始める」の上のチェックで切れる）。',
      '熟語に対応した。大学受験までの定番熟語（約1000件）が、意味と例文つきで候補に出る。',
      '1区切りが5枚になった。単語帳のページをカメラで撮って、まとめて追加できる。',
    ],
  },
];

const KEY = 'tangocho-seen-update';
export const latestUpdate = () => UPDATES[0]?.date ?? '';

// まだ見ていないお知らせがあるか
export function hasUnseenUpdate(storage: Pick<Storage, 'getItem'> = localStorage): boolean {
  try {
    return storage.getItem(KEY) !== latestUpdate();
  } catch {
    return false;
  }
}

export function markUpdatesSeen(storage: Pick<Storage, 'setItem'> = localStorage): void {
  try {
    storage.setItem(KEY, latestUpdate());
  } catch {
    // 保存できない環境では毎回印が出ないよう何もしない
  }
}
