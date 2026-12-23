import { useState } from 'react';
import { aiAvailable, generateExample } from './store';
import { pairSource, type ExamplePair, type ExampleSource } from './types';

export interface ExampleValue {
  en: string;
  ja: string;
  source?: ExampleSource;
}

interface Props {
  word: string;
  meanings: string[]; // 選択中の意味(AI に渡す)
  choices: ExamplePair[]; // Tatoeba の例文候補
  value: ExampleValue;
  onChange: (v: ExampleValue) => void;
}

// 例文の入力欄: Tatoeba の候補から選ぶ / AI で作る / 自分で書く
export default function ExampleField({ word, meanings, choices, value, onChange }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const runAi = async () => {
    setBusy(true);
    setError('');
    try {
      const ex = await generateExample(word, meanings);
      onChange({ en: ex.en, ja: ex.ja, source: 'ai' });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // 手で書き換えたら「自分で入力」扱いにする(AI の例文は手直ししても AI のまま=再生成しない)
  const edit = (patch: Partial<ExampleValue>) =>
    onChange({ ...value, ...patch, source: value.source === 'ai' ? 'ai' : 'manual' });

  return (
    <>
      <h3 className="label">例文</h3>
      {choices.length > 0 && (
        <div className="ex-choices">
          {choices.map((pair) => (
            <button
              key={pair[0]}
              className={value.en === pair[0] ? 'ex-choice on' : 'ex-choice'}
              onClick={() => onChange({ en: pair[0], ja: pair[1], source: pairSource(pair) })}
            >
              <span className="ex-en">{pair[0]}</span>
              <span className="ex-ja">{pair[1]}</span>
            </button>
          ))}
          {choices.some((p) => pairSource(p) === 'tatoeba') ? (
            <p className="credit">
              例文: <a href="https://tatoeba.org/" target="_blank" rel="noreferrer">Tatoeba</a> (CC BY 2.0 FR)
            </p>
          ) : (
            <p className="credit">例文: このアプリで作成</p>
          )}
        </div>
      )}

      {aiAvailable && value.source !== 'ai' && (
        <button className="btn ai wide" onClick={runAi} disabled={busy || meanings.length === 0}>
          {busy ? '例文を作っています…' : '✨ AI で例文を作る'}
        </button>
      )}
      {aiAvailable && value.source !== 'ai' && meanings.length === 0 && (
        <p className="muted small">意味を選ぶと、その意味に合った例文を AI で作れる。</p>
      )}
      {value.source === 'ai' && <p className="muted small">AI で作った例文（Gemini）。誤りが含まれることがある。</p>}
      {error && <p className="warn-text small">{error}</p>}

      <textarea className="field" rows={2} placeholder="英文" value={value.en} onChange={(e) => edit({ en: e.target.value })} />
      <input className="field" placeholder="和訳" value={value.ja} onChange={(e) => edit({ ja: e.target.value })} />
    </>
  );
}
