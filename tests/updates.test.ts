// アップデートのお知らせ: 見ていないものがあるときだけ印を出す
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasUnseenUpdate, latestUpdate, markUpdatesSeen, UPDATES } from '../src/updates.ts';

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

test('お知らせは新しい順で、見たら印が消える', () => {
  assert.ok(UPDATES.every((u, i) => i === 0 || u.date < UPDATES[i - 1].date));
  assert.match(UPDATES[0].title, /やり直し/);
  const s = mem();
  assert.equal(hasUnseenUpdate(s), true);
  markUpdatesSeen(s);
  assert.equal(hasUnseenUpdate(s), false);
  // さらに新しいお知らせが足されたら、また印が出る
  s.setItem('tangocho-seen-update', '2000-01-01');
  assert.equal(hasUnseenUpdate(s), true);
  assert.equal(latestUpdate(), UPDATES[0].date);
});
