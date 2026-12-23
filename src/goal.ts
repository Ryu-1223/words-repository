// 毎日の目標(1日に DAILY_SETS セット完了)と連続学習日数。日付は端末の現地時刻で数える
import type { GoalStats } from './types';

// 1日の目標セット数。1セット5枚なので、2セット = 10枚
export const DAILY_SETS = 2;

export const todayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const yesterdayKey = (d = new Date()) => todayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1));

export const EMPTY_GOAL: GoalStats = { lastDay: '', streak: 0, totalDays: 0, todaySets: 0 };

// 今日すでに完了したセット数(setsDay が無い古いデータは lastDay の日のセット数とみなす)
const setsOn = (g: GoalStats, day: string) => ((g.setsDay ?? g.lastDay) === day ? g.todaySets : 0);

// 1セット完了したときの記録の更新
//   その日のセット数を1増やし、DAILY_SETS に届いたところで目標達成として連続・累計日数を更新する
//   (前日に達成していた: 連続+1 / 間が空いた: 連続を1からやり直す)
export function recordSet(g: GoalStats | undefined, now = new Date()): GoalStats {
  const cur = g ?? EMPTY_GOAL;
  const today = todayKey(now);
  const sets = setsOn(cur, today) + 1;
  const next: GoalStats = { ...cur, setsDay: today, todaySets: sets };
  if (sets >= DAILY_SETS && cur.lastDay !== today) {
    next.lastDay = today;
    next.streak = cur.lastDay === yesterdayKey(now) ? cur.streak + 1 : 1;
    next.totalDays = cur.totalDays + 1;
  }
  return next;
}

// 表示用: 今日達成したか、今日のセット数、現在の連続日数(昨日まで続いていれば今日まだでも途切れていない)
export function goalView(
  g: GoalStats | undefined,
  now = new Date(),
): { doneToday: boolean; streak: number; totalDays: number; todaySets: number; left: number } {
  const cur = g ?? EMPTY_GOAL;
  const today = todayKey(now);
  const doneToday = cur.lastDay === today;
  const alive = doneToday || cur.lastDay === yesterdayKey(now);
  const todaySets = setsOn(cur, today);
  return { doneToday, streak: alive ? cur.streak : 0, totalDays: cur.totalDays, todaySets, left: Math.max(0, DAILY_SETS - todaySets) };
}
