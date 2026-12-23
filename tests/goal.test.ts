import { test } from 'node:test';
import assert from 'node:assert/strict';
import { goalView, recordSet } from '../src/goal.ts';
import { isNew, isReview, isWeak, weakest } from '../src/srs.ts';
import type { Word } from '../src/types.ts';

const d = (s: string) => new Date(s + 'T12:00:00');

test('連続学習日数(1日2セットで達成)', () => {
  // 1セット目: まだ達成していない
  let g = recordSet(undefined, d('2026-12-01'));
  assert.deepEqual(g, { lastDay: '', streak: 0, totalDays: 0, todaySets: 1, setsDay: '2026-12-01' });
  assert.deepEqual(goalView(g, d('2026-12-01')), { doneToday: false, streak: 0, totalDays: 0, todaySets: 1, left: 1 });
  // 2セット目で達成、3セット目は数だけ増える
  g = recordSet(g, d('2026-12-01'));
  assert.deepEqual([g.lastDay, g.streak, g.totalDays, g.todaySets], ['2026-12-01', 1, 1, 2]);
  g = recordSet(g, d('2026-12-01'));
  assert.deepEqual([g.streak, g.totalDays, g.todaySets], [1, 1, 3]);
  // 翌日: 1セットでは連続は増えないが、途切れてもいない
  g = recordSet(g, d('2026-12-02'));
  assert.deepEqual([g.streak, g.totalDays, g.todaySets], [1, 1, 1]);
  assert.deepEqual(goalView(g, d('2026-12-02')), { doneToday: false, streak: 1, totalDays: 1, todaySets: 1, left: 1 });
  g = recordSet(g, d('2026-12-02'));
  assert.deepEqual([g.streak, g.totalDays], [2, 2]);
  // 昨日まで続いていれば今日まだでも途切れていない、2日空くと 0
  assert.deepEqual(goalView(g, d('2026-12-03')), { doneToday: false, streak: 2, totalDays: 2, todaySets: 0, left: 2 });
  assert.equal(goalView(g, d('2026-12-04')).streak, 0);
  g = recordSet(recordSet(g, d('2026-12-05')), d('2026-12-05'));
  assert.deepEqual([g.streak, g.totalDays], [1, 3]);
  // 月またぎ
  const nov = { lastDay: '2026-11-30', streak: 4, totalDays: 9, todaySets: 2 };
  assert.equal(recordSet(recordSet(nov, d('2026-12-01')), d('2026-12-01')).streak, 5);
  // 以前の形式(1セットで達成していた日)は、その日は達成のまま
  assert.equal(goalView({ lastDay: '2026-12-10', streak: 3, totalDays: 5, todaySets: 1 }, d('2026-12-10')).doneToday, true);
});

test('単語の分類', () => {
  const DAY = 86400000;
  const NOW = 1_800_000_000_000;
  const w = (p: Partial<Word>): Word => ({ id: 'x', word: 'x', meanings: [], ipa: '', kana: '', example: '', createdAt: 0, correct: 0, wrong: 0, lastStudiedAt: 0, ...p });
  const fresh = w({});
  const weakDue = w({ word: 'a', lastStudiedAt: NOW - 2 * DAY, level: 1, dueAt: NOW - DAY, wrong: 3 });
  const weak2 = w({ word: 'b', lastStudiedAt: NOW - DAY, level: 2, dueAt: NOW + DAY, correct: 2, wrong: 1 });
  // 1回正解しただけ(間違い0)は苦手ではない / 間違いの割合が3割未満も苦手ではない / 定着した単語も苦手ではない
  const once = w({ word: 'd', lastStudiedAt: NOW - DAY, level: 2, dueAt: NOW + DAY, correct: 1 });
  const rare = w({ word: 'e', lastStudiedAt: NOW - DAY, level: 3, dueAt: NOW + DAY, correct: 4, wrong: 1 });
  const mastered = w({ word: 'f', lastStudiedAt: NOW - DAY, level: 6, dueAt: NOW + DAY, correct: 1, wrong: 2 });
  assert.deepEqual([once, rare, mastered].map((x) => isWeak(x, NOW)), [false, false, false]);
  const good = w({ word: 'c', lastStudiedAt: NOW - DAY, level: 5, dueAt: NOW + 10 * DAY });
  assert.deepEqual([isNew(fresh), isReview(fresh, NOW), isWeak(fresh, NOW)], [true, false, false]);
  assert.deepEqual([isReview(weakDue, NOW), isWeak(weakDue, NOW)], [true, true]);
  assert.deepEqual([isReview(weak2, NOW), isWeak(weak2, NOW)], [false, true]);
  assert.deepEqual([isReview(good, NOW), isWeak(good, NOW)], [false, false]);
  assert.deepEqual(weakest([good, weak2, fresh, weakDue], 5, NOW).map((x) => x.word), ['a', 'b']);
});
