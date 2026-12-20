import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planImport } from '../src/legacy.ts';

const NOW = 1_800_000_000_000;
const lookup = async (w: string) => (w === 'abandon' ? { ipa: 'əˈbændən', kana: 'アバンダン' } : null);

test('旧データを新しい形式に変換する', async () => {
  const plan = await planImport(
    {
      folders: [{ id: 'F1', name: '英検準2級', createdAt: 5 }],
      vocab: [
        { id: 'a', term: 'abandon', senses: [{ partOfSpeech: '動詞', meaning: '捨てる' }, { partOfSpeech: '名詞', meaning: '奔放' }], example: 'He abandoned the plan.', exampleTranslation: '彼は計画を断念した。', level: 2, folderId: 'F1', createdAt: 10, updatedAt: 20 },
        { id: 'b', term: 'look up to', senses: [{ partOfSpeech: '熟語', meaning: '尊敬する' }], level: 0, folderId: 'gone', createdAt: 11 },
        { id: 'c', term: 'Vague', senses: [{ partOfSpeech: '形容詞', meaning: 'あいまいな' }], level: 3, folderId: null },
        { id: 'd', term: 'old', meaning: '古い', learned: true },
        { id: 'e', term: '  ', senses: [{ partOfSpeech: '名詞', meaning: 'x' }] },
      ],
    },
    new Set(['vague']),
    new Set(),
    lookup,
    NOW,
  );
  assert.deepEqual(plan.folders, [{ id: 'F1', name: '英検準2級', createdAt: 5 }]);
  assert.deepEqual(plan.skipped, ['Vague']);
  assert.equal(plan.invalid, 1);
  const [a, b, d] = plan.words;
  assert.deepEqual(a.meanings, ['《動》捨てる', '《名》奔放']);
  assert.equal(a.ipa, 'əˈbændən');
  assert.equal(a.level, 3);
  assert.equal(a.dueAt, NOW);
  assert.equal(a.lastStudiedAt, 20);
  assert.equal(a.folderId, 'F1');
  assert.equal(a.exampleJa, '彼は計画を断念した。');
  assert.equal(a.exampleSource, 'manual');
  assert.equal(a.addedBy, 'teacher');
  assert.equal(a.createdAt, 10);
  assert.deepEqual(b.meanings, ['尊敬する']);
  assert.equal(b.id, 'look up to');
  assert.equal(b.level, 0);
  assert.equal(b.dueAt, 0);
  assert.equal(b.folderId, null); // 存在しないフォルダは未分類
  assert.equal(b.exampleSource, undefined);
  assert.deepEqual(d.meanings, ['古い']);
  assert.equal(d.level, 5); // v1 の learned → 旧 Lv3 → 新 Lv5
});
