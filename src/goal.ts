// 毎日の目標(1日に1セット完了)と連続学習日数。日付は端末の現地時刻で数える
import type { GoalStats } from './types';

export const todayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const yesterdayKey = (d = new Date()) => todayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1));

export const EMPTY_GOAL: GoalStats = { lastDay: '', streak: 0, totalDays: 0, todaySets: 0 };

// 1セット完了したときの記録の更新
//   同じ日: 連続日数・累計日数は変えずセット数だけ増やす / 前日に達成していた: 連続+1 / 間が空いた: 連続を1からやり直す
export function recordSet(g: GoalStats | undefined, now = new Date()): GoalStats {
  const cur = g ?? EMPTY_GOAL;
  const today = todayKey(now);
  if (cur.lastDay === today) return { ...cur, todaySets: cur.todaySets + 1 };
  return {
    lastDay: today,
    streak: cur.lastDay === yesterdayKey(now) ? cur.streak + 1 : 1,
    totalDays: cur.totalDays + 1,
    todaySets: 1,
  };
}

// 表示用: 今日達成したか、現在の連続日数(昨日まで続いていれば今日まだでも途切れていない)
export function goalView(g: GoalStats | undefined, now = new Date()): { doneToday: boolean; streak: number; totalDays: number; todaySets: number } {
  const cur = g ?? EMPTY_GOAL;
  const doneToday = cur.lastDay === todayKey(now);
  const alive = doneToday || cur.lastDay === yesterdayKey(now);
  return { doneToday, streak: alive ? cur.streak : 0, totalDays: cur.totalDays, todaySets: doneToday ? cur.todaySets : 0 };
}
