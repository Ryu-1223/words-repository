// 復習通知の判定(サーバー側)。アプリの src/srs.ts・src/goal.ts と同じ規則で数える(INTERVAL_DAYS は level の無い古いデータの推定用で、srs.ts の LEGACY_INTERVAL_DAYS と同じ値)
export interface WordLike {
  correct?: number;
  wrong?: number;
  lastStudiedAt?: number;
  level?: number;
  dueAt?: number;
}
export interface GoalLike {
  lastDay?: string;
  streak?: number;
  dailySets?: number; // 自分で決めた1日の目標セット数(src/goal.ts の goalTarget と同じ扱い)
}

const DAY = 24 * 60 * 60 * 1000;
const INTERVAL_DAYS = [0, 1, 2, 4, 7, 15, 30, 60];

// 復習期限(level が無い古いデータは正解・間違いの回数から推定する: srs.ts の stored と同じ)
function dueAtOf(w: WordLike): number {
  if (w.level !== undefined) return w.dueAt ?? 0;
  const level = Math.max(0, Math.min(3, (w.correct ?? 0) - (w.wrong ?? 0)));
  return (w.lastStudiedAt ?? 0) + INTERVAL_DAYS[level] * DAY;
}

// 今日の復習 = 学習したことがあり、期限が来ている単語の数
export function reviewCount(words: WordLike[], now = Date.now()): number {
  return words.filter((w) => (w.lastStudiedAt ?? 0) > 0 && dueAtOf(w) <= now).length;
}

// 日本時間の日付 'YYYY-MM-DD'
export function jstKey(now = new Date()): string {
  return new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

// 通知の文面。送らない場合は null(復習が無い、または今日すでに目標を達成した)
export function reminder(review: number, goal: GoalLike | undefined, now = new Date()): { title: string; body: string } | null {
  if (review <= 0) return null;
  const today = jstKey(now);
  if (goal?.lastDay === today) return null;
  const yesterday = jstKey(new Date(now.getTime() - DAY));
  const streak = goal?.lastDay === yesterday ? (goal.streak ?? 0) : 0;
  return {
    title: `今日の復習が ${review} 語ある`,
    body:
      streak > 0
        ? `今日の目標を達成して ${streak + 1} 日連続にしよう 🔥`
        : goal?.dailySets === 1
          ? '1セット(5枚)で今日の目標を達成できる'
          : '1セット(5枚)だけでも学習しよう',
  };
}
