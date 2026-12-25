import { useState } from 'react';
import { goalView, MAX_SETS, MIN_SETS, setDailySets } from './goal';
import { saveGoal } from './store';
import { isNew, isReview, lastStudied, weakest, effectiveLevel } from './srs';
import LevelMeter from './LevelMeter';
import type { GoalStats, Word } from './types';

// 毎日の目標カード: 連続日数・今日の達成状況・累計日数
// editable のときは「目標を変える」から1日のセット数を自分で決められる(本人のプロフィールの goal.dailySets に保存)
export default function GoalCard({
  goal,
  compact = false,
  editable = false,
  uid = null,
}: {
  goal: GoalStats | undefined;
  compact?: boolean;
  editable?: boolean;
  uid?: string | null;
}) {
  const g = goalView(goal);
  const [editing, setEditing] = useState(false);
  const choose = (n: number) => {
    setEditing(false);
    if (n !== g.target) void saveGoal(uid, setDailySets(goal, n));
  };
  return (
    <div className={`goal-card ${g.doneToday ? 'done' : ''} ${compact ? 'compact' : ''}`}>
      <div className="goal-streak">
        <span className="goal-fire" aria-hidden>
          {g.streak > 0 ? '🔥' : '🌱'}
        </span>
        <b>{g.streak}</b> 日連続
      </div>
      <div className="goal-today">{g.doneToday
          ? `今日の目標 達成 ✓（${g.todaySets} セット）`
          : g.todaySets > 0
            ? `今日の目標: あと ${g.left} セット（${g.todaySets} / ${g.target}）`
            : `今日の目標: ${g.target} セット学習する`}</div>
      <div className="goal-total muted">
        累計 {g.totalDays} 日
        {editable && !editing && (
          <button className="link small goal-edit" onClick={() => setEditing(true)}>
            目標を変える
          </button>
        )}
      </div>
      {editable && editing && (
        <div className="goal-picker">
          <span className="small">1日に</span>
          <select className="field" value={g.target} onChange={(e) => choose(Number(e.target.value))} autoFocus>
            {Array.from({ length: MAX_SETS - MIN_SETS + 1 }, (_, i) => MIN_SETS + i).map((n) => (
              <option key={n} value={n}>
                {n} セット（{n * 5} 枚）
              </option>
            ))}
          </select>
          <button className="link small" onClick={() => setEditing(false)}>
            閉じる
          </button>
        </div>
      )}
    </div>
  );
}

// 「今日」「昨日」「N日前」
export function daysAgo(ts: number, now = Date.now()): string {
  if (!ts) return '未学習';
  const day = (t: number) => {
    const d = new Date(t);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  const n = Math.round((day(now) - day(ts)) / 86400000);
  return n <= 0 ? '今日' : n === 1 ? '昨日' : `${n}日前`;
}

// 講師画面: 生徒の学習状況まとめ
export function StudentStats({ words, goal }: { words: Word[]; goal: GoalStats | undefined }) {
  const g = goalView(goal);
  const last = lastStudied(words);
  const review = words.filter((w) => isReview(w)).length;
  const fresh = words.filter(isNew).length;
  const weak = weakest(words, 5);
  return (
    <section className="panel student-stats">
      <h2 className="title">学習状況</h2>
      <div className="stat-grid">
        <div>
          <span className="muted">最終学習</span>
          <b>{daysAgo(last)}</b>
        </div>
        <div>
          <span className="muted">連続 / 累計</span>
          <b>
            {g.streak}日 / {g.totalDays}日
          </b>
        </div>
        <div>
          <span className="muted">今日の目標</span>
          <b>{g.doneToday ? `達成（${g.todaySets} / ${g.target}）` : `未達成（${g.todaySets} / ${g.target}）`}</b>
        </div>
        <div>
          <span className="muted">復習待ち</span>
          <b className={review > 0 ? 'warn-num' : ''}>{review} 語</b>
        </div>
        <div>
          <span className="muted">未学習</span>
          <b>{fresh} 語</b>
        </div>
      </div>
      {weak.length > 0 && (
        <>
          <h3 className="label">苦手な単語</h3>
          <p className="muted small">間違いの割合が3割以上で、まだ定着していない単語（割合が高い順）</p>
          <ul className="weak-list">
            {weak.map((w) => (
              <li key={w.id}>
                <span className="weak-word">{w.word}</span>
                <span className="muted small">
                  間違い {w.wrong} / {w.correct + w.wrong} 回
                </span>
                <LevelMeter level={effectiveLevel(w)} compact />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
