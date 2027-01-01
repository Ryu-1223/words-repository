// 理解度(間隔反復)の計算。ライトナー方式を基本に、表で即答できたかと、学習しない期間の忘却を加味する。
// UI や Firestore に依存しない純粋関数だけを置く(tests/srs.test.ts でテストする)。
import type { Word } from './types';

export const MAX_LEVEL = 7;
const DAY = 24 * 60 * 60 * 1000;
// レベルごとの復習間隔(日)。レベル0は未習得で、すぐ出題する。
// 最初の段階は短く(Lv1 は半日後 = その日のうちにもう一度出る)、上の段階ほど長い
export const INTERVAL_DAYS = [0, 0.5, 1, 3, 7, 14, 30, 60];
// 忘却で1下がるまでの期間(日)の最小値。短い間隔のレベルがすぐ下がらないようにする
const MIN_DECAY_DAYS = 2;
// level の無い古いデータの期限の推定に使う間隔(サーバーの api/_review.ts と同じ値。変えない)
const LEGACY_INTERVAL_DAYS = [0, 1, 2, 4];

// 1セッションでのカードの結果
//  front: 表のまま右スワイプ(意味を見ずに自信あり) / back: 裏を見てから正解
//  once: 途中で1回だけ左スワイプ(やり直し1回) / missed: 途中で2回以上左スワイプ
export type Outcome = 'front' | 'back' | 'once' | 'missed';

// やり直し(左スワイプ)の回数と、最後の正解が表のままだったかから結果を決める
export const outcomeOf = (retries: number, flipped: boolean): Outcome =>
  retries >= 2 ? 'missed' : retries === 1 ? 'once' : flipped ? 'back' : 'front';

const clamp = (n: number) => Math.max(0, Math.min(MAX_LEVEL, n));

// 保存されているレベルと期限。level が無い既存データは正解・間違いの回数から控えめに推定する
export function stored(w: Word): { level: number; dueAt: number } {
  if (w.level !== undefined) return { level: clamp(w.level), dueAt: w.dueAt ?? 0 };
  if (!w.lastStudiedAt) return { level: 0, dueAt: 0 };
  const level = clamp(Math.min(3, w.correct - w.wrong));
  return { level, dueAt: w.lastStudiedAt + LEGACY_INTERVAL_DAYS[level] * DAY };
}

// 忘却を反映した現在の理解度:
//   期限を過ぎた分だけ、そのレベルの復習間隔1つ分(最低2日)ごとに1下がる(一度覚えた単語は1未満にはしない)
//   effective = max(min(level,1), level - floor((now - dueAt) / max(interval(level), 2日)))
export function effectiveLevel(w: Word, now = Date.now()): number {
  const { level, dueAt } = stored(w);
  if (level === 0) return 0;
  const overdue = now - dueAt;
  if (overdue <= 0) return level;
  const drop = Math.floor(overdue / (Math.max(INTERVAL_DAYS[level], MIN_DECAY_DAYS) * DAY));
  return Math.max(1, level - drop);
}

// 学習結果から次のレベルを決める(現在の理解度 = 忘却後のレベルを基準にする)。
// 最初の段階は上がりやすく、上の段階ほど上がりにくい:
//   front (表のまま正解) : Lv3 までは +2、Lv4 から上は +1
//   back  (裏を見て正解) : Lv4 までは +1。Lv5 から上はそのまま(Lv6・7 には表のまま正解しないと上がれない)
//   once  (やり直し1回)  : Lv3 までは +1(最後は正解して見ているので進める)、Lv4 はそのまま、Lv5 から上は -1
//   missed(やり直し2回以上): Lv0 は +1、Lv1・2 はそのまま、Lv3・4 は -1、Lv5 から上は -2
export function nextLevel(cur: number, outcome: Outcome): number {
  if (outcome === 'front') return clamp(cur + (cur <= 3 ? 2 : 1));
  if (outcome === 'back') return clamp(cur <= 4 ? cur + 1 : cur);
  if (outcome === 'once') return cur <= 3 ? cur + 1 : cur === 4 ? 4 : cur - 1;
  if (cur === 0) return 1;
  if (cur <= 2) return cur;
  return cur <= 4 ? cur - 1 : cur - 2;
}

export function nextState(w: Word, outcome: Outcome, now = Date.now()): { level: number; dueAt: number } {
  const level = nextLevel(effectiveLevel(w, now), outcome);
  return { level, dueAt: now + INTERVAL_DAYS[level] * DAY };
}

// 復習期限が来ているか(未学習の単語も含む)
export function isDue(w: Word, now = Date.now()): boolean {
  return stored(w).dueAt <= now;
}

// 出題する単語を選ぶ。
//   1. 期限が来た復習(学習済み)を、理解度が低い順・期限が古い順に最大 size - minNew 枚
//   2. 未学習の単語を登録が古い順に、残りの枠へ(未学習があれば最低 minNew 枚 = 枚数の3割を切り上げ。5枚なら2枚)
//   3. まだ枠が余れば、残りの復習 → 残りの未学習 → 期限前の単語(理解度が低い順)で埋める
// 未学習が大量にあっても今日の復習が後回しにならず、復習が溜まっていても新しい単語が少しずつ入る。
// 出題順はシャッフルする
export function pickDeck(words: Word[], size: number, now = Date.now(), rand = Math.random, minNew = Math.ceil(size * 0.3)): Word[] {
  const byLevel = (a: Word, b: Word) =>
    effectiveLevel(a, now) - effectiveLevel(b, now) || stored(a).dueAt - stored(b).dueAt;
  const reviews = words.filter((w) => isReview(w, now)).sort(byLevel);
  const fresh = words.filter(isNew).sort((a, b) => a.createdAt - b.createdAt);
  const ahead = words.filter((w) => !isNew(w) && !isDue(w, now)).sort(byLevel);

  const reviewSlots = Math.max(0, size - Math.min(minNew, fresh.length));
  const takeReview = reviews.slice(0, reviewSlots);
  const takeNew = fresh.slice(0, size - takeReview.length);
  const deck = [...takeReview, ...takeNew];
  // 枠が余った分を補う
  for (const w of [...reviews.slice(takeReview.length), ...fresh.slice(takeNew.length), ...ahead]) {
    if (deck.length >= size) break;
    deck.push(w);
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

// 表示用の段階
export type Stage = { key: 'new' | 'learning' | 'growing' | 'almost' | 'mastered'; label: string };
export function stageOf(level: number): Stage {
  if (level <= 0) return { key: 'new', label: '未習得' };
  if (level <= 2) return { key: 'learning', label: '学習中' };
  if (level <= 4) return { key: 'growing', label: '定着中' };
  if (level <= 6) return { key: 'almost', label: 'ほぼ定着' };
  return { key: 'mastered', label: '定着' };
}
export const STAGES: Stage['key'][] = ['new', 'learning', 'growing', 'almost', 'mastered'];

// 単語帳全体の段階ごとの語数
export function stageCounts(words: Word[], now = Date.now()): Record<Stage['key'], number> {
  const c = { new: 0, learning: 0, growing: 0, almost: 0, mastered: 0 };
  for (const w of words) c[stageOf(effectiveLevel(w, now)).key]++;
  return c;
}

// ---------- 単語の分類(出題範囲・集計用) ----------
// 未学習: 一度も学習していない
export const isNew = (w: Word) => !w.lastStudiedAt;
// 今日の復習: 学習したことがあり、復習期限が来ている
export const isReview = (w: Word, now = Date.now()) => !isNew(w) && isDue(w, now);
// 苦手: 間違えたことがあり、間違いの割合が3割以上で、まだ定着していない(現在の理解度が4以下)。
// 理解度だけで決めると「1回正解しただけ」の単語まで入るため、実際の正誤を基準にする
export const WEAK_RATE = 0.3;
export const wrongRate = (w: Word) => (w.correct + w.wrong > 0 ? w.wrong / (w.correct + w.wrong) : 0);
export const isWeak = (w: Word, now = Date.now()) =>
  !isNew(w) && w.wrong >= 1 && wrongRate(w) >= WEAK_RATE && effectiveLevel(w, now) <= 4;

// 苦手な単語の上位: 間違いの割合が高い順、同じなら間違いが多い順・理解度が低い順
export function weakest(words: Word[], n: number, now = Date.now()): Word[] {
  return words
    .filter((w) => isWeak(w, now))
    .sort(
      (a, b) =>
        wrongRate(b) - wrongRate(a) ||
        b.wrong - a.wrong ||
        effectiveLevel(a, now) - effectiveLevel(b, now) ||
        b.lastStudiedAt - a.lastStudiedAt,
    )
    .slice(0, n);
}

// 最後に学習した日時(単語帳全体)。0 = 未学習
export const lastStudied = (words: Word[]) => words.reduce((m, w) => Math.max(m, w.lastStudiedAt || 0), 0);
