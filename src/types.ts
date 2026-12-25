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
  level?: number; // 理解度レベル 0〜7(最後に学習した時点。無い既存データは srs.ts で推定する)
  dueAt?: number; // 次に復習すべき日時 (ms, 0 = すぐ)
  folderId?: string | null; // 所属フォルダの ID (無い・null = 未分類)
  addedBy?: Role; // 追加した人の役割(無い既存データは生徒が追加したものとみなす)
}

// 単語帳のフォルダ(users/{uid}/folders/{id})
export interface Folder {
  id: string;
  name: string;
  createdAt: number;
}

// 役割: 講師(家庭教師・塾講師) / 生徒
export type Role = 'student' | 'teacher';

// users/{uid} のプロフィール。本名は持たない(ユーザー名・表示名は偽名でよい)
export interface Profile {
  role: Role;
  username?: string; // ログイン用のユーザー名
  displayName?: string; // 講師の画面に出る名前(生徒が設定)
  createdAt?: number;
  goal?: GoalStats; // 毎日の目標と連続学習日数(生徒)
}

// 毎日の目標の記録。日付は 'YYYY-MM-DD'(端末の現地時刻)
export interface GoalStats {
  lastDay: string; // 最後に目標(1日に目標のセット数を完了)を達成した日
  streak: number; // その日までの連続達成日数
  totalDays: number; // 累計達成日数
  todaySets: number; // setsDay に完了したセット数
  setsDay?: string; // todaySets を数えている日(無い古いデータは lastDay)
  dailySets?: number; // 自分で決めた1日の目標セット数(無ければ goal.ts の DAILY_SETS)
}

export interface Invite {
  code: string;
  expiresAt: number;
}
export interface TeacherLink {
  teacherUid: string;
  teacherName: string;
  joinedAt: number;
}
export interface StudentLink {
  studentUid: string;
  joinedAt: number;
}

// tatoeba: Tatoeba の対訳例文 / wordnet: WordNet の英文のみの例文 / ai: AI で作成 / manual: 自分で入力
// app = 辞書に収録した、このアプリで作った例文(Tatoeba に合う例文が無い熟語用)
export type ExampleSource = 'tatoeba' | 'wordnet' | 'ai' | 'manual' | 'app';

// 例文1件 [英文, 和訳]
// [英文, 和訳] は Tatoeba の例文。3つ目が 'a' のものはこのアプリで作った例文
export type ExamplePair = [string, string] | [string, string, 'a'];
export const pairSource = (p: ExamplePair): ExampleSource => (p[2] === 'a' ? 'app' : 'tatoeba');

// 辞書の1項目: [単語, 意味(" / "区切り), 発音記号, カタカナ読み, 例文, 頻度順位(0=不明)]
// [見出し, 意味, 発音記号, カタカナ, 例文(英文), 頻度順位, 定番熟語のレベル(1 = 基本, 2 = 標準, 3 = 発展)]
export type DictEntry = [string, string, string, string, string, number, (1 | 2 | 3)?];
export const LEVEL_LABEL = { 1: '基本', 2: '標準', 3: '発展' } as const;

// 単語 → ID。大文字小文字と余分な空白の違いを無視し、Firestore の ID に使えない "/" を置換する
// 入力された英単語・熟語の表記をそろえる: 前後と連続する空白、全角空白、曲がった引用符(’)、全角の～
export function normalizeTerm(word: string): string {
  return word
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u3000\s]+/g, ' ')
    .replace(/～/g, '~')
    .trim();
}

// 熟語(空白を含む見出し)かどうか
export function isPhrase(word: string): boolean {
  return normalizeTerm(word).includes(' ');
}

export function wordId(word: string): string {
  return word.trim().toLowerCase().replace(/\s+/g, ' ').replace(/\//g, '／');
}
