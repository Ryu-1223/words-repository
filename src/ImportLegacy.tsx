import { useState } from 'react';
import { lookup } from './dict';
import { useFolders } from './Folders';
import { fetchLegacy, LEVEL_MAP, planImport, type ImportPlan } from './legacy';
import { bulkImport } from './store';
import type { Word } from './types';

// 講師画面: 旧アプリ「専用単語帳」の単語とフォルダを、この生徒の単語帳へ取り込む
export default function ImportLegacy({ studentUid, studentName, words, onClose }: { studentUid: string; studentName: string; words: Word[]; onClose: () => void }) {
  const folders = useFolders(studentUid);
  const [projectId, setProjectId] = useState('');
  const [step, setStep] = useState<'input' | 'loading' | 'preview' | 'writing' | 'done'>('input');
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [levels, setLevels] = useState<number[]>([0, 0, 0, 0]); // 旧レベルごとの語数
  const [folderNames, setFolderNames] = useState<string[]>([]);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');

  // 旧データを読み、変換結果のプレビューを作る(この時点ではどこにも書き込まない)
  const load = async () => {
    setError('');
    setStep('loading');
    try {
      const legacy = await fetchLegacy(projectId.trim());
      if (legacy.vocab.length === 0) throw new Error('旧単語帳に単語が見つからない');
      const p = await planImport(
        legacy,
        new Set(words.map((w) => w.id)),
        new Set(folders.map((f) => f.id)),
        async (w) => {
          const e = await lookup(w);
          return e ? { ipa: e[2], kana: e[3] } : null;
        },
      );
      const lv = [0, 0, 0, 0];
      for (const w of p.words) lv[LEVEL_MAP.indexOf(w.level ?? 0)]++;
      setLevels(lv);
      setFolderNames(legacy.folders.map((f) => f.name));
      setPlan(p);
      setStep('preview');
    } catch (e) {
      setError((e as Error).message);
      setStep('input');
    }
  };

  const run = async () => {
    if (!plan) return;
    setStep('writing');
    setError('');
    try {
      await bulkImport(studentUid, plan.folders, plan.words, setProgress);
      setStep('done');
    } catch (e) {
      const code = (e as { code?: string }).code;
      setError(code === 'permission-denied' ? '書き込む権限が無い。Firebase のセキュリティルールが新しいものになっているか確認する。' : '取り込みに失敗した: ' + (e as Error).message);
      setStep('preview');
    }
  };

  const total = plan ? plan.folders.length + plan.words.length : 0;
  return (
    <div className="sheet-back" onClick={step === 'writing' ? undefined : onClose}>
      <div className="sheet import" onClick={(e) => e.stopPropagation()}>
        <h2 className="title">旧単語帳から取り込む</h2>
        {(step === 'input' || step === 'loading') && (
          <>
            <p className="muted small">
              旧アプリ「専用単語帳」の単語とフォルダを {studentName} さんの単語帳にコピーする。旧単語帳のデータは変更しない。
            </p>
            <h3 className="label">旧単語帳の Firebase プロジェクト ID</h3>
            <input className="field" value={projectId} placeholder="例: my-old-vocab" autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={(e) => setProjectId(e.target.value)} />
            <button className="btn primary wide" disabled={!projectId.trim() || step === 'loading'} onClick={load}>
              {step === 'loading' ? '読み込んでいます…' : '読み込んで確認する'}
            </button>
          </>
        )}
        {plan && (step === 'preview' || step === 'writing') && (
          <>
            <ul className="import-summary">
              <li>
                取り込む単語: <b>{plan.words.length}</b> 語
              </li>
              <li>
                旧レベル別: Lv0 {levels[0]} / Lv1 {levels[1]} / Lv2 {levels[2]} / Lv3 {levels[3]} 語（新しい理解度では Lv0 / 1 / 3 / 5）
              </li>
              <li>フォルダ: {folderNames.length ? folderNames.join('、') : 'なし'}{plan.folders.length < folderNames.length && '（作成済みのものは作らない）'}</li>
              {plan.skipped.length > 0 && (
                <li>
                  登録済みのため飛ばす: {plan.skipped.length} 語（{plan.skipped.slice(0, 5).join(', ')}
                  {plan.skipped.length > 5 && ' ほか'}）
                </li>
              )}
              {plan.invalid > 0 && <li>単語や意味が空で取り込めない: {plan.invalid} 件</li>}
            </ul>
            <p className="muted small">
              例: {plan.words.slice(0, 3).map((w) => `${w.word}（${w.meanings.join('、')}）`).join(' / ')}
            </p>
            <button className="btn primary wide" disabled={step === 'writing' || total === 0} onClick={run}>
              {step === 'writing' ? `取り込んでいます… ${progress} / ${total}` : `${plan.words.length} 語を取り込む`}
            </button>
          </>
        )}
        {step === 'done' && plan && (
          <p className="ok-text">
            {plan.words.length} 語{plan.folders.length > 0 && `とフォルダ ${plan.folders.length} 件`}を取り込んだ。
          </p>
        )}
        {error && <p className="warn-text small">{error}</p>}
        {step !== 'writing' && (
          <div className="row end">
            <button className="btn" onClick={onClose}>
              閉じる
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
