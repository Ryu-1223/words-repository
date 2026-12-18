// 単語帳に登録する1件分のデータ
export interface Word {
  id: string; // 単語を正規化した文字列(重複登録の防止に使う)
  word: string; // 英単語・熟語・表現
  meanings: string[]; // 日本語の意味(複数可)
  ipa: string; // 発音記号
  kana: string; // カタカナ読み
  example: string; // 例文(英文)
  exampleJa?: string; // 例文の和訳
  exampleSource?: ExampleSource; // 例文の出どころ
  createdAt: number; // 登録日時 (ms)
  correct: number; // 学習で1回目から正解した回数
  wrong: number; // 学習で間違えた回数
  lastStudiedAt: number; // 最後に学習した日時 (0 = 未学習)
}

// tatoeba: Tatoeba の対訳例文 / wordnet: WordNet の英文のみの例文 / ai: AI で作成 / manual: 自分で入力
export type ExampleSource = 'tatoeba' | 'wordnet' | 'ai' | 'manual';

// 例文1件 [英文, 和訳]
export type ExamplePair = [string, string];

// 辞書の1項目: [単語, 意味(" / "区切り), 発音記号, カタカナ読み, 例文, 頻度順位(0=不明)]
export type DictEntry = [string, string, string, string, string, number];

// 単語 → ID。大文字小文字と余分な空白の違いを無視し、Firestore の ID に使えない "/" を置換する
export function wordId(word: string): string {
  return word.trim().toLowerCase().replace(/\s+/g, ' ').replace(/\//g, '／');
}
