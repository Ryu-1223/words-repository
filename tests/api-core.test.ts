// AI 例文 API の中身のテスト(Firebase と Gemini は偽物に差し替える)
// 実行: npx tsx --test tests/api-core.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPrompt, cacheKey, callGemini, handleExample, jstDay, parseInput, type Deps } from '../api/_core.ts';

function fakeDeps(over: Partial<Deps> = {}) {
  const cache = new Map<string, { en: string; ja: string }>();
  const usage = new Map<string, number>();
  let generated = 0;
  const deps: Deps = {
    verifyToken: async (t) => {
      if (t !== 'good') throw new Error('bad token');
      return 'uid1';
    },
    getCached: async (k) => cache.get(k) ?? null,
    setCached: async (k, ex) => void cache.set(k, ex),
    takeQuota: async (uid, day, perUser, total) => {
      const u = usage.get(day + uid) ?? 0;
      const t = usage.get(day) ?? 0;
      if (u >= perUser) return 'user';
      if (t >= total) return 'total';
      usage.set(day + uid, u + 1);
      usage.set(day, t + 1);
      return 'ok';
    },
    generate: async (w) => {
      generated++;
      return { en: `I ${w} it.`, ja: 'それを〜する。' };
    },
    ...over,
  };
  return { deps, cache, count: () => generated };
}
const body = { word: 'abandon', meanings: ['…を捨てる'] };
const limits = { perUser: 2, total: 100 };

test('トークンが無い・不正なら 401', async () => {
  const { deps } = fakeDeps();
  assert.equal((await handleExample(undefined, body, deps, limits)).status, 401);
  assert.equal((await handleExample('Bearer bad', body, deps, limits)).status, 401);
});

test('入力が不正なら 400', async () => {
  const { deps } = fakeDeps();
  for (const b of [null, {}, { word: '', meanings: ['a'] }, { word: 'abandon', meanings: [] }, { word: '日本語', meanings: ['a'] }, { word: 'a'.repeat(80), meanings: ['x'] }]) {
    assert.equal((await handleExample('Bearer good', b, deps, limits)).status, 400, JSON.stringify(b));
  }
  assert.deepEqual(parseInput({ word: ' look forward to ', meanings: [' 楽しみに待つ '] }), { word: 'look forward to', meanings: ['楽しみに待つ'] });
});

test('生成済みの組み合わせは再生成せず、回数にも数えない', async () => {
  const { deps, count } = fakeDeps();
  const r1 = await handleExample('Bearer good', body, deps, limits);
  assert.equal(r1.status, 200);
  assert.equal(r1.body.cached, false);
  const r2 = await handleExample('Bearer good', body, deps, limits);
  assert.equal(r2.body.cached, true);
  assert.equal(count(), 1);
  // 意味が違えば別の例文として生成する
  const r3 = await handleExample('Bearer good', { word: 'abandon', meanings: ['奔放さ'] }, deps, limits);
  assert.equal(r3.body.cached, false);
  // 1日2回の上限に達したので3語目は 429
  const r4 = await handleExample('Bearer good', { word: 'vague', meanings: ['曖昧な'] }, deps, limits);
  assert.equal(r4.status, 429);
  assert.match(String(r4.body.error), /1日 2 回/);
  // キャッシュ済みなら上限後でも返る
  assert.equal((await handleExample('Bearer good', body, deps, limits)).status, 200);
});

test('全体の上限', async () => {
  const { deps } = fakeDeps();
  const r = await handleExample('Bearer good', body, deps, { perUser: 5, total: 0 });
  assert.equal(r.status, 429);
});

test('生成に失敗したら 502 で、キャッシュしない', async () => {
  const { deps, cache } = fakeDeps({ generate: async () => { throw new Error('boom'); } });
  assert.equal((await handleExample('Bearer good', body, deps, limits)).status, 502);
  assert.equal(cache.size, 0);
});

test('日付は日本時間で区切る', () => {
  assert.equal(jstDay(new Date('2026-12-18T14:59:00Z')), '2026-12-18');
  assert.equal(jstDay(new Date('2026-12-18T15:00:00Z')), '2026-12-19');
  assert.equal(cacheKey('Abandon', ['b', 'a']), cacheKey(' abandon ', ['a', 'b']));
});

test('Gemini へのリクエストと応答の解釈', async () => {
  let seen: { url: string; init: RequestInit } | null = null;
  const fake = (async (url: string, init: RequestInit) => {
    seen = { url, init };
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"en":"He abandoned the plan.","ja":"彼はその計画を断念した。"}' }] } }] }));
  }) as unknown as typeof fetch;
  const ex = await callGemini('abandon', ['…を断念する'], 'KEY', 'gemini-x', fake);
  assert.deepEqual(ex, { en: 'He abandoned the plan.', ja: '彼はその計画を断念した。' });
  assert.equal(seen!.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-x:generateContent');
  assert.equal((seen!.init.headers as Record<string, string>)['x-goog-api-key'], 'KEY');
  const sent = JSON.parse(String(seen!.init.body));
  assert.equal(sent.generationConfig.responseMimeType, 'application/json');
  assert.match(sent.contents[0].parts[0].text, /abandon/);
  assert.match(buildPrompt('abandon', ['…を断念する']), /…を断念する/);
  // エラー応答や不正な形は例外にする
  const err = (async () => new Response('quota', { status: 429 })) as unknown as typeof fetch;
  await assert.rejects(callGemini('a', ['b'], 'K', 'm', err));
  const bad = (async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"en":""}' }] } }] }))) as unknown as typeof fetch;
  await assert.rejects(callGemini('a', ['b'], 'K', 'm', bad));
});
