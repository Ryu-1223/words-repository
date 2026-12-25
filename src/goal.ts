// 毎日の目標(1日に目標のセット数を完了)と連続学習日数。日付は端末の現地時刻で数える
import type { GoalStats } from './types';

// 1日の目標セット数の既定値。1セット5枚なので、2セット = 10枚
export const DAILY_SETS = 2;
// 自分で決められる目標の範囲(1セット = 5枚 〜 10セット = 50枚)
export const MIN_SETS = 1;
export const MAX_SETS = 10;

// その人の1日の目標セット数(未設定・壊れた値は既定値)
export function goalTarget(g: GoalStats | undefined): number {
  const n = g?.dailySets;
  return typeof n === 'number' && Number.isInteger(n) && n >= MIN_SETS && n <= MAX_SETS ? n : DAILY_SETS;
}

export const todayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const yesterdayKey = (d = new Date()) => todayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1));

export const EMPTY_GOAL: GoalStats = { lastDay: '', streak: 0, totalDays: 0, todaySets: 0 };

// 今日すでに完了したセット数(setsDay が無い古いデータは lastDay の日のセット数とみなす)
const setsOn = (g: GoalStats, day: string) => ((g.setsDay ?? g.lastDay) === day ? g.todaySets : 0);

// 1セット完了したときの記録の更新
//   その日のセット数を1増やし、目標のセット数に届いたところで目標達成として連続・累計日数を更新する
//   (前日に達成していた: 連続+1 / 間が空いた: 連続を1からやり直す)
export function recordSet(g: GoalStats | undefined, now = new Date()): GoalStats {
  const cur = g ?? EMPTY_GOAL;
  const today = todayKey(now);
  const sets = setsOn(cur, today) + 1;
  const next: GoalStats = { ...cur, setsDay: today, todaySets: sets };
  return sets >= goalTarget(cur) ? achieve(next, cur, now) : next;
}

// 今日の目標を達成した記録にする(今日すでに達成済みなら何もしない)
function achieve(next: GoalStats, cur: GoalStats, now: Date): GoalStats {
  const today = todayKey(now);
  if (cur.lastDay === today) return next;
  return { ...next, lastDay: today, streak: cur.lastDay === yesterdayKey(now) ? cur.streak + 1 : 1, totalDays: cur.totalDays + 1 };
}

// 1日の目標セット数を変える
//   今日すでに新しい目標以上のセットを終えていれば、その場で今日の目標を達成にする。
//   目標を上げても、今日すでに達成した記録は取り消さない
export function setDailySets(g: GoalStats | undefined, sets: number, now = new Date()): GoalStats {
  const cur = g ?? EMPTY_GOAL;
  const n = Math.min(MAX_SETS, Math.max(MIN_SETS, Math.round(sets)));
  const next: GoalStats = { ...cur, dailySets: n };
  const done = setsOn(cur, todayKey(now));
  return done > 0 && done >= n ? achieve(next, cur, now) : next;
}

// 表示用: 今日達成したか、今日のセット数、現在の連続日数(昨日まで続いていれば今日まだでも途切れていない)
export function goalView(
  g: GoalStats | undefined,
  now = new Date(),
): { doneToday: boolean; streak: number; totalDays: number; todaySets: number; left: number; target: number } {
  const cur = g ?? EMPTY_GOAL;
  const today = todayKey(now);
  const doneToday = cur.lastDay === today;
  const alive = doneToday || cur.lastDay === yesterdayKey(now);
  const todaySets = setsOn(cur, today);
  const target = goalTarget(cur);
  return { doneToday, streak: alive ? cur.streak : 0, totalDays: cur.totalDays, todaySets, left: Math.max(0, target - todaySets), target };
}
