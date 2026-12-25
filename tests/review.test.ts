import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reminder, reviewCount, jstKey } from '../api/_review.ts';
import { isReview } from '../src/srs.ts';
import type { Word } from '../src/types.ts';

const DAY = 86400000;
const NOW = Date.parse('2026-12-20T09:00:00Z'); // 日本時間 18:00
const w = (p: Partial<Word>): Word => ({ id: 'x', word: 'x', meanings: [], ipa: '', kana: '', example: '', createdAt: 0, correct: 0, wrong: 0, lastStudiedAt: 0, ...p });

test('サーバーの復習数はアプリの isReview と一致する', () => {
  const words = [
    w({}),
    w({ lastStudiedAt: NOW - 2 * DAY, level: 1, dueAt: NOW - DAY }),
    w({ lastStudiedAt: NOW - DAY, level: 3, dueAt: NOW + DAY }),
    w({ lastStudiedAt: NOW - 3 * DAY, correct: 2, wrong: 0 }), // level 無しの古いデータ(Lv2 = 2日)
    w({ lastStudiedAt: NOW - DAY, correct: 3, wrong: 0 }), // Lv3 = 4日、まだ
  ];
  assert.equal(reviewCount(words, NOW), words.filter((x) => isReview(x, NOW)).length);
  assert.equal(reviewCount(words, NOW), 2);
});

test('通知の文面', () => {
  const now = new Date(NOW);
  assert.equal(jstKey(now), '2026-12-20');
  assert.equal(reminder(0, undefined, now), null);
  assert.equal(reminder(3, { lastDay: '2026-12-20', streak: 2 }, now), null); // 今日は達成済み
  assert.deepEqual(reminder(3, { lastDay: '2026-12-19', streak: 2 }, now), { title: '今日の復習が 3 語ある', body: '今日の目標を達成して 3 日連続にしよう 🔥' });
  assert.equal(reminder(3, { lastDay: '2026-12-10', streak: 5 }, now)?.body, '1セット(5枚)だけでも学習しよう');
  // 日本時間の日付: UTC 16:00 は翌日
  assert.equal(jstKey(new Date('2026-12-20T16:00:00Z')), '2026-12-21');
});

test('reminder: 目標が1セットの人には達成できることを伝える', () => {
  const now = new Date('2026-12-20T09:00:00Z');
  assert.equal(reminder(3, { lastDay: '2026-12-10', streak: 5, dailySets: 1 }, now)?.body, '1セット(5枚)で今日の目標を達成できる');
});
