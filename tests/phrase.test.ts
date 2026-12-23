// 熟語まわりのテスト: 表記の正規化、辞書の候補、読み上げ用の表記、例文生成の指示
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isPhrase, normalizeTerm, wordId } from '../src/types.ts';
import { examplesFor, lookup, suggest } from '../src/dict.ts';
import { speechText } from '../src/speech.ts';
import { buildPrompt } from '../api/_core.ts';

// 辞書ファイルは public/ にあるものをそのまま読む
globalThis.fetch = (async (url: string) => {
  const file = path.join('public', url);
  if (!fs.existsSync(file)) return { ok: false, json: async () => null };
  return { ok: true, json: async () => JSON.parse(fs.readFileSync(file, 'utf8')) };
}) as unknown as typeof fetch;

test('normalizeTerm / wordId: 空白・大文字・引用符の違いで別物にしない', () => {
  assert.equal(normalizeTerm('  give\u3000 up '), 'give up');
  assert.equal(normalizeTerm('make up one’s mind'), "make up one's mind");
  assert.equal(wordId(normalizeTerm('Look  Forward to')), wordId('look forward to'));
  assert.equal(isPhrase('give up'), true);
  assert.equal(isPhrase(' abandon '), false);
});

test('suggest: 定番熟語が途中まで打った段階で出る', async () => {
  const s = await suggest('look forw', new Set());
  assert.equal(s[0][0], 'look forward to');
  const g = (await suggest('give', new Set())).map((e) => e[0]);
  assert.equal(g[0], 'give');
  assert.ok(g.includes('give up'), g.join(','));
  // 余分な空白があっても同じ
  assert.equal((await suggest('in  spite', new Set()))[0][0], 'in spite of');
});

test('suggest: 2語目以降からも熟語が出る / 登録済みは出ない', async () => {
  const s = (await suggest('spite', new Set())).map((e) => e[0]);
  assert.ok(s.includes('in spite of'), s.join(','));
  const ex = (await suggest('spite', new Set(['in spite of']))).map((e) => e[0]);
  assert.ok(!ex.includes('in spite of'));
});

test('lookup: 定番熟語に意味が付いている', async () => {
  for (const p of ['give up', 'look forward to', 'in spite of', 'take part in', 'put up with', 'as well as']) {
    const e = await lookup(p);
    assert.ok(e && e[1].length > 0, p);
  }
  assert.match((await lookup('give up'))![1], /あきらめる/);
});

test('speechText: A・B などの空欄は読まない', () => {
  assert.equal(speechText('take A for B'), 'take, for');
  assert.equal(speechText('not only A but also B'), 'not only, but also');
  assert.equal(speechText("make up one's mind"), "make up one's mind");
  assert.equal(speechText('a lot of'), 'a lot of');
});

test('buildPrompt: 熟語のときだけ熟語として使う指示を足す', () => {
  assert.match(buildPrompt('give up', ['あきらめる']), /熟語なので/);
  assert.doesNotMatch(buildPrompt('abandon', ['捨てる']), /熟語なので/);
});

test('定番熟語: レベルが付き、約1000件ある / 意味のずれる例文はアプリの例文に置き換わる', async () => {
  const core = fs.readFileSync('data/phrases-core.tsv', 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('#'));
  assert.ok(core.length >= 800 && core.length <= 1200, String(core.length));
  assert.equal((await lookup('give up'))![6], 1);
  assert.equal((await lookup('give rise to'))![6], 3);
  // 「come up with」は Tatoeba だと別の意味の文が当たるので、アプリで作った例文になる
  const ex = await examplesFor('come up with');
  assert.equal(ex[0][2], 'a');
  assert.match(ex[0][0], /came up with/);
  // Tatoeba で合うものはそのまま
  assert.equal((await examplesFor('look forward to'))[0][2], undefined);
});
