import { test } from 'node:test';
import assert from 'node:assert/strict';
import { callGeminiPhoto, cleanWords, handlePhoto, type PhotoDeps } from '../api/_photo.ts';

const IMG = 'A'.repeat(200);
const deps = (over: Partial<PhotoDeps> = {}): PhotoDeps => ({
  verifyToken: async (t) => (t === 'good' ? 'u1' : Promise.reject(new Error('bad'))),
  takeQuota: async () => 'ok',
  read: async () => ['abandon', '1. vivid', 'look up to', 'Abandon', '放棄する', 'This is a long example sentence here.', ''],
  ...over,
});
const limits = { perUser: 10, total: 100 };

test('写真の読み取り: 見出し語だけを整えて返す', async () => {
  const r = await handlePhoto('Bearer good', { image: IMG, mime: 'image/jpeg' }, deps(), limits);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.words, ['abandon', 'vivid', 'look up to']);
});

test('写真の読み取り: ログイン・入力・回数上限・失敗', async () => {
  assert.equal((await handlePhoto(undefined, { image: IMG, mime: 'image/jpeg' }, deps(), limits)).status, 401);
  assert.equal((await handlePhoto('Bearer bad', { image: IMG, mime: 'image/jpeg' }, deps(), limits)).status, 401);
  assert.equal((await handlePhoto('Bearer good', { image: IMG, mime: 'image/gif' }, deps(), limits)).status, 400);
  assert.equal((await handlePhoto('Bearer good', { image: 'x', mime: 'image/jpeg' }, deps(), limits)).status, 400);
  assert.equal((await handlePhoto('Bearer good', { image: 'A'.repeat(3_000_001), mime: 'image/jpeg' }, deps(), limits)).status, 400);
  // 回数上限のときは Gemini を呼ばない
  let called = false;
  const r = await handlePhoto('Bearer good', { image: IMG, mime: 'image/png' }, deps({ takeQuota: async () => 'user', read: async () => ((called = true), []) }), limits);
  assert.equal(r.status, 429);
  assert.equal(called, false);
  assert.equal((await handlePhoto('Bearer good', { image: IMG, mime: 'image/png' }, deps({ read: async () => Promise.reject(new Error('x')) }), limits)).status, 502);
});

test('cleanWords: 重複・日本語・長い文を除き、上限で切る', () => {
  assert.deepEqual(cleanWords(['run', 'RUN', 'run.', 123, 'take part in', 'a b c d e f g', 'make up one’s mind', '～ in spite of']), ['run', 'take part in', "make up one's mind", 'in spite of']);
  assert.equal(cleanWords(Array.from({ length: 300 }, (_, i) => 'w' + 'a'.repeat(i % 50) + String.fromCharCode(97 + (i % 26)) + 'x'.repeat(Math.floor(i / 50)))).length, 150);
});

test('Gemini への送り方と応答の読み取り', async () => {
  let sent: any;
  const fake = (async (_url: string, init: any) => {
    sent = JSON.parse(init.body);
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"words":["vivid","abandon"]}' }] } }] }));
  }) as typeof fetch;
  assert.deepEqual(await callGeminiPhoto(IMG, 'image/jpeg', 'k', 'm', fake), ['vivid', 'abandon']);
  assert.equal(sent.contents[0].parts[0].inline_data.data, IMG);
});
