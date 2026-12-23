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
    w({ word: 'notdue', level: 1, dueAt: NOW + DAY, lastStudiedAt: NOW - DAY }),
    w({ word: 'due5', level: 5, dueAt: NOW - DAY, lastStudiedAt: NOW - 9 * DAY }),
    w({ word: 'new' }),
    w({ word: 'due2', level: 2, dueAt: NOW - DAY, lastStudiedAt: NOW - 3 * DAY }),
  ];
  const deck = pickDeck(words, 3, NOW, () => 0.999).map((x) => x.word).sort();
  assert.deepEqual(deck, ['due2', 'due5', 'new']);
  assert.deepEqual(stageCounts(words, NOW), { new: 1, learning: 2, growing: 0, almost: 1, mastered: 0 });
});

test('おまかせ(5枚): 復習は最大3枚、新しい単語は最低2枚', () => {
  const fresh = Array.from({ length: 50 }, (_, i) => w({ word: `new${i}`, createdAt: i }));
  const due = Array.from({ length: 20 }, (_, i) => w({ word: `due${i}`, level: 1, dueAt: NOW - DAY, lastStudiedAt: NOW - 2 * DAY }));
  const deck = pickDeck([...fresh, ...due], 5, NOW);
  assert.equal(deck.length, 5);
  assert.equal(deck.filter((x) => x.word.startsWith('due')).length, 3);
  // 復習が少なければ新しい単語で埋める / 未学習が無ければ復習だけで5枚
  assert.equal(pickDeck([...fresh, due[0]], 5, NOW).filter((x) => x.word.startsWith('due')).length, 1);
  assert.equal(pickDeck(due, 5, NOW).length, 5);
});

test('おまかせ: 未学習が大量にあっても期限の来た復習を優先し、新しい単語も最低3枚入れる', () => {
  const fresh = Array.from({ length: 381 }, (_, i) => w({ word: `new${i}`, createdAt: i }));
  const due = Array.from({ length: 5 }, (_, i) => w({ word: `due${i}`, level: 2, dueAt: NOW - DAY, lastStudiedAt: NOW - 3 * DAY }));
  const deck = pickDeck([...fresh, ...due], 10, NOW);
  assert.equal(deck.filter((x) => x.word.startsWith('due')).length, 5);
  assert.equal(deck.length, 10);
  // 復習が多いときは最大7枚で、新しい単語が3枚入る(登録が古い順)
  const manyDue = Array.from({ length: 20 }, (_, i) => w({ word: `due${i}`, level: 1, dueAt: NOW - DAY, lastStudiedAt: NOW - 2 * DAY }));
  const deck2 = pickDeck([...fresh, ...manyDue], 10, NOW);
  assert.equal(deck2.filter((x) => x.word.startsWith('due')).length, 7);
  assert.deepEqual(deck2.filter((x) => x.word.startsWith('new')).map((x) => x.word).sort(), ['new0', 'new1', 'new2']);
  // 未学習が無ければ復習だけで10枚
  assert.equal(pickDeck(manyDue, 10, NOW).length, 10);
  // 復習も未学習も足りなければ期限前の単語で埋める
  const ahead = w({ word: 'ahead', level: 3, dueAt: NOW + DAY, lastStudiedAt: NOW - DAY });
  assert.deepEqual(pickDeck([due[0], fresh[0], ahead], 10, NOW).map((x) => x.word).sort(), ['ahead', 'due0', 'new0']);
});
