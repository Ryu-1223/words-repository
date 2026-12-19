import { test } from 'node:test';
import assert from 'node:assert/strict';
import { effectiveLevel, nextState, pickDeck, stageCounts, stored } from '../src/srs.ts';
import type { Word } from '../src/types.ts';

const DAY = 86400000;
const NOW = 1_800_000_000_000;
const w = (p: Partial<Word>): Word => ({
  id: p.word ?? 'x', word: 'x', meanings: [], ipa: '', kana: '', example: '', createdAt: 0,
  correct: 0, wrong: 0, lastStudiedAt: 0, ...p,
});

test('表で正解は+2、裏で正解は+1、間違いは半減(最低1)', () => {
  const base = w({ level: 3, dueAt: NOW });
  assert.equal(nextState(base, 'front', NOW).level, 5);
  assert.equal(nextState(base, 'back', NOW).level, 4);
  assert.equal(nextState(base, 'missed', NOW).level, 1);
  assert.equal(nextState(w({ level: 7, dueAt: NOW }), 'missed', NOW).level, 3);
  assert.equal(nextState(w({}), 'missed', NOW).level, 1);
  assert.equal(nextState(w({ level: 7, dueAt: NOW }), 'front', NOW).level, 7);
  // 次の期限はレベルの間隔 (レベル5 = 15日)
  assert.equal(nextState(base, 'front', NOW).dueAt, NOW + 15 * DAY);
});

test('期限超過で間隔1つ分ごとに1下がる', () => {
  const x = w({ level: 4, dueAt: NOW }); // 間隔7日
  assert.equal(effectiveLevel(x, NOW + 6 * DAY), 4);
  assert.equal(effectiveLevel(x, NOW + 7 * DAY), 3);
  assert.equal(effectiveLevel(x, NOW + 100 * DAY), 1);
  assert.equal(effectiveLevel(w({ level: 4, dueAt: NOW + DAY }), NOW), 4);
  // 忘却後のレベルから上げる
  assert.equal(nextState(x, 'back', NOW + 14 * DAY).level, 3);
});

test('既存データのレベル推定', () => {
  assert.deepEqual(stored(w({})), { level: 0, dueAt: 0 });
  assert.equal(stored(w({ correct: 5, wrong: 1, lastStudiedAt: NOW })).level, 3);
  assert.equal(stored(w({ correct: 1, wrong: 3, lastStudiedAt: NOW })).level, 0);
});

test('出題は期限切れ・低レベルを優先', () => {
  const words = [
    w({ word: 'notdue', level: 1, dueAt: NOW + DAY }),
    w({ word: 'due5', level: 5, dueAt: NOW - DAY }),
    w({ word: 'new' }),
    w({ word: 'due2', level: 2, dueAt: NOW - DAY }),
  ];
  const deck = pickDeck(words, 3, NOW, () => 0.999).map((x) => x.word).sort();
  assert.deepEqual(deck, ['due2', 'due5', 'new']);
  assert.deepEqual(stageCounts(words, NOW), { new: 1, learning: 2, growing: 0, almost: 1, mastered: 0 });
});
