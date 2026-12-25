import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PREFS, effectiveScope, loadPrefs, savePrefs } from '../src/studyPrefs.ts';

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

test('前回の選択をアカウントごとに保存して読み出す', () => {
  const s = mem();
  assert.deepEqual(loadPrefs('u1', s), DEFAULT_PREFS);
  savePrefs('u1', { scope: 'f1', kind: 'weak', autoSpeak: false }, s);
  assert.deepEqual(loadPrefs('u1', s), { scope: 'f1', kind: 'weak', autoSpeak: false });
  assert.deepEqual(loadPrefs('u2', s), DEFAULT_PREFS); // 別のアカウントには引き継がない
});

test('壊れた値・知らない値は既定に戻す', () => {
  const s = mem();
  s.m.set('tangocho-study-prefs:u1', '{not json');
  assert.deepEqual(loadPrefs('u1', s), DEFAULT_PREFS);
  s.m.set('tangocho-study-prefs:u1', JSON.stringify({ scope: 5, kind: 'hard', autoSpeak: 'yes' }));
  assert.deepEqual(loadPrefs('u1', s), DEFAULT_PREFS);
  s.m.set('tangocho-study-prefs:u1', JSON.stringify({ scope: 'none', kind: 'review' }));
  assert.deepEqual(loadPrefs('u1', s), { scope: 'none', kind: 'review', autoSpeak: true });
});

test('削除されたフォルダは「すべて」として扱う', () => {
  const folders = [{ id: 'f1', name: 'A', createdAt: 0 }];
  assert.equal(effectiveScope('f1', folders), 'f1');
  assert.equal(effectiveScope('gone', folders), 'all');
  assert.equal(effectiveScope('none', []), 'none');
});
