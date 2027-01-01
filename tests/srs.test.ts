import { test } from 'node:test';
import assert from 'node:assert/strict';
import { effectiveLevel, nextState, outcomeOf, pickDeck, stageCounts, stored } from '../src/srs.ts';
import type { Word } from '../src/types.ts';

const DAY = 86400000;
const NOW = 1_800_000_000_000;
const w = (p: Partial<Word>): Word => ({
  id: p.word ?? 'x', word: 'x', meanings: [], ipa: '', kana: '', example: '', createdAt: 0,
  correct: 0, wrong: 0, lastStudiedAt: 0, ...p,
});

test('レベルの上がり方: 最初は上がりやすく、上ほど上がりにくい', () => {
  const at = (level: number, o: 'front' | 'back' | 'once' | 'missed') => nextState(w({ level, dueAt: NOW }), o, NOW).level;
  // 表のまま正解: Lv3 までは +2、Lv4 からは +1
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((l) => at(l, 'front')), [2, 3, 4, 5, 5, 6, 7, 7]);
  // 裏を見て正解: Lv4 までは +1、Lv5 からはそのまま
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((l) => at(l, 'back')), [1, 2, 3, 4, 5, 5, 6, 7]);
  // やり直し1回: Lv3 までは +1、Lv4 はそのまま、Lv5 からは -1
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((l) => at(l, 'once')), [1, 2, 3, 4, 4, 4, 5, 6]);
  // やり直し2回以上: Lv0 は +1、Lv1・2 はそのまま、Lv3・4 は -1、Lv5 からは -2
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((l) => at(l, 'missed')), [1, 1, 2, 2, 3, 3, 4, 5]);
  assert.equal(nextState(w({}), 'missed', NOW).level, 1); // 未学習の単語
  // やり直しの回数と表裏から結果を決める
  assert.deepEqual([outcomeOf(0, false), outcomeOf(0, true), outcomeOf(1, false), outcomeOf(1, true), outcomeOf(2, false), outcomeOf(5, true)], ['front', 'back', 'once', 'once', 'missed', 'missed']);
  // 次の期限はレベルの間隔 (Lv1 = 半日、Lv5 = 14日)
  assert.equal(nextState(w({}), 'missed', NOW).dueAt, NOW + 0.5 * DAY);
  assert.equal(nextState(w({ level: 3, dueAt: NOW }), 'front', NOW).dueAt, NOW + 14 * DAY);
});

test('やり直し1回ずつでも、数日で定着中まで上がる / 定着には表のまま正解が要る', () => {
  // 1日目に間違えながら覚え、その後は期限が来たら裏を見て正解する人
  let x = w({});
  let t = NOW;
  const study = (o: 'front' | 'back' | 'once' | 'missed') => {
    const n = nextState(x, o, t);
    x = { ...x, level: n.level, dueAt: n.dueAt, lastStudiedAt: t };
    t = n.dueAt; // 期限が来た時点で次に学習する
  };
  study('once'); // Lv1
  study('once'); // Lv2 (同じ日の夜)
  study('back'); // Lv3
  study('back'); // Lv4
  assert.equal(x.level, 4);
  assert.ok(x.lastStudiedAt - NOW <= 5 * DAY, String((x.lastStudiedAt - NOW) / DAY)); // 4日半ほどで定着中
  study('back');
  study('back');
  study('back');
  assert.equal(x.level, 5); // 裏を見ての正解だけでは Lv5 で止まる
  study('front');
  study('front');
  assert.equal(x.level, 7);
});

test('期限超過で間隔1つ分ごとに1下がる', () => {
  const x = w({ level: 4, dueAt: NOW }); // 間隔7日
  assert.equal(effectiveLevel(x, NOW + 6 * DAY), 4);
  assert.equal(effectiveLevel(x, NOW + 7 * DAY), 3);
  assert.equal(effectiveLevel(x, NOW + 100 * DAY), 1);
  assert.equal(effectiveLevel(w({ level: 4, dueAt: NOW + DAY }), NOW), 4);
  // 忘却後のレベルから上げる
  assert.equal(nextState(x, 'back', NOW + 14 * DAY).level, 3);
  // 間隔の短いレベルでも、下がるのは2日ごと(Lv2 の間隔は1日)
  const y = w({ level: 2, dueAt: NOW });
  assert.equal(effectiveLevel(y, NOW + 1.5 * DAY), 2);
  assert.equal(effectiveLevel(y, NOW + 2 * DAY), 1);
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
