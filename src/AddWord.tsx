import { useEffect, useMemo, useState } from 'react';
import { examplesFor, splitMeanings, suggest } from './dict';
import ExampleField, { type ExampleValue } from './ExampleField';
import { FolderSelect, useFolders } from './Folders';
import { saveWord } from './store';
import { canSpeak, speak } from './speech';
import { wordId, type DictEntry, type ExamplePair, type Role, type Word } from './types';

interface Props {
  words: Word[];
  uid: string | null; // 単語帳の持ち主(講師が生徒の単語帳に追加するときは生徒の uid)
  addedBy?: Role; // 追加する人の役割
  editing: Word | null; // null なら新規登録
  onEdit: (w: Word) => void; // 登録済み単語の編集に切り替える
  onDone: () => void;
}

// 入力フォームの内容
interface Draft {
  word: string;
  candidates: string[]; // 意味の候補(辞書由来 + 自分で追加したもの)
  selected: string[]; // 選択中の意味
  ipa: string;
  kana: string;
  example: ExampleValue;
  choices: ExamplePair[]; // Tatoeba の例文候補
}

export default function AddWord({ words, uid, addedBy = 'student', editing, onEdit, onDone }: Props) {
  const [input, setInput] = useState('');
  const [suggestions, setSuggestions] = useState<DictEntry[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [custom, setCustom] = useState('');
  const [saved, setSaved] = useState('');
  const folders = useFolders(uid);
  // 登録先フォルダ(編集時は元のフォルダ。新規は直前に選んだフォルダを引き継ぐ)
  const [folderId, setFolderId] = useState<string | null>(editing?.folderId ?? null);

  // 登録済み単語の索引
  const registered = useMemo(() => new Map(words.map((w) => [w.id, w])), [words]);
  const registeredSet = useMemo(() => new Set(words.map((w) => w.word.toLowerCase())), [words]);

  // 編集モード: 既存の内容でフォームを開き、辞書にある意味候補も併せて出す
  useEffect(() => {
    if (!editing) return;
    let alive = true;
    const base: Draft = {
      word: editing.word,
      candidates: [...editing.meanings],
      selected: [...editing.meanings],
      ipa: editing.ipa,
      kana: editing.kana,
      example: { en: editing.example, ja: editing.exampleJa ?? '', source: editing.exampleSource },
      choices: [],
    };
    setDraft(base);
    suggest(editing.word, new Set(), 1).then((hit) => {
      if (!alive || !hit[0] || hit[0][0].toLowerCase() !== editing.word.toLowerCase()) return;
      const extra = splitMeanings(hit[0][1]).filter((m) => !base.candidates.includes(m));
      setDraft((d) => (d ? { ...d, candidates: [...d.candidates, ...extra] } : d));
    });
    examplesFor(editing.word).then((choices) => alive && setDraft((d) => (d ? { ...d, choices } : d)));
    return () => {
      alive = false;
    };
  }, [editing]);

  // 入力のたびに未登録の候補を検索する
  useEffect(() => {
    let alive = true;
    suggest(input, registeredSet).then((s) => alive && setSuggestions(s));
    return () => {
      alive = false;
    };
  }, [input, registeredSet]);

  const duplicate = input.trim() ? registered.get(wordId(input)) : undefined;

  // 候補を選んだとき: 辞書の情報でフォームを埋める
  const pick = (e: DictEntry) => {
    setSaved('');
    // 例文は Tatoeba の対訳を優先し、無ければ辞書(WordNet)の英文を初期値にする
    const fallback: ExampleValue = e[4] ? { en: e[4], ja: '', source: 'wordnet' } : { en: '', ja: '' };
    setDraft({ word: e[0], candidates: splitMeanings(e[1]), selected: [], ipa: e[2], kana: e[3], example: fallback, choices: [] });
    examplesFor(e[0]).then((choices) => {
      if (!choices.length) return;
      setDraft((d) =>
        d && d.word === e[0]
          ? { ...d, choices, example: d.example.source === 'wordnet' || !d.example.en ? { en: choices[0][0], ja: choices[0][1], source: 'tatoeba' } : d.example }
          : d,
      );
    });
  };
  // 辞書に無い単語・熟語・表現を手入力で登録する
  const pickManual = () => {
    setSaved('');
    setDraft({ word: input.trim(), candidates: [], selected: [], ipa: '', kana: '', example: { en: '', ja: '' }, choices: [] });
  };

  const toggle = (m: string) =>
    setDraft((d) =>
      d ? { ...d, selected: d.selected.includes(m) ? d.selected.filter((x) => x !== m) : [...d.selected, m] } : d,
    );

  const addCustom = () => {
    const m = custom.trim();
    if (!m || !draft) return;
    setDraft({
      ...draft,
      candidates: draft.candidates.includes(m) ? draft.candidates : [m, ...draft.candidates],
      selected: draft.selected.includes(m) ? draft.selected : [...draft.selected, m],
    });
    setCustom('');
  };

  const save = async () => {
    if (!draft || draft.selected.length === 0) return;
    const word: Word = {
      ...(editing ?? {}), // 編集時は学習記録などの項目を引き継ぐ
      id: editing?.id ?? wordId(draft.word),
      word: draft.word,
      meanings: draft.selected,
      ipa: draft.ipa.trim(),
      kana: draft.kana.trim(),
      example: draft.example.en.trim(),
      exampleJa: draft.example.ja.trim(),
      exampleSource: draft.example.en.trim() ? (draft.example.source ?? 'manual') : undefined,
      createdAt: editing?.createdAt ?? Date.now(),
      correct: editing?.correct ?? 0,
      wrong: editing?.wrong ?? 0,
      lastStudiedAt: editing?.lastStudiedAt ?? 0,
      addedBy: editing ? editing.addedBy : addedBy,
      folderId: folderId && folders.some((f) => f.id === folderId) ? folderId : null,
    };
    await saveWord(uid, word);
    setSaved(`「${word.word}」を${editing ? '更新' : '登録'}した`);
    setDraft(null);
    setInput('');
    onDone();
  };

  // ---------- ステップ2: 意味の選択と詳細 ----------
  if (draft) {
    return (
      <section className="panel">
        <button
          className="link"
          onClick={() => {
            setDraft(null);
            if (editing) onDone();
          }}
        >
          ← {editing ? '編集をやめる' : '単語を選び直す'}
        </button>
        <div className="headword-row">
          <h2 className="headword">{draft.word}</h2>
          {canSpeak && (
            <button className="icon-btn" aria-label="発音を聞く" onClick={() => speak(draft.word)}>
              🔊
            </button>
          )}
        </div>

        <h3 className="label">覚えたい意味を選ぶ（複数可）</h3>
        {draft.candidates.length === 0 && <p className="muted">辞書に候補が無いので、下の欄に意味を入力する</p>}
        <div className="chips">
          {draft.candidates.map((m) => (
            <button key={m} className={draft.selected.includes(m) ? 'chip on' : 'chip'} onClick={() => toggle(m)}>
              {m}
            </button>
          ))}
        </div>
        <div className="row">
          <input
            className="field"
            placeholder="自分で意味を入力"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addCustom()}
          />
          <button className="btn" onClick={addCustom} disabled={!custom.trim()}>
            追加
          </button>
        </div>

        <h3 className="label">発音記号</h3>
        <input className="field" value={draft.ipa} onChange={(e) => setDraft({ ...draft, ipa: e.target.value })} />
        <h3 className="label">カタカナ読み（目安）</h3>
        <input className="field" value={draft.kana} onChange={(e) => setDraft({ ...draft, kana: e.target.value })} />
        <ExampleField
          word={draft.word}
          meanings={draft.selected}
          choices={draft.choices}
          value={draft.example}
          onChange={(example) => setDraft((d) => (d ? { ...d, example } : d))}
        />

        <h3 className="label">フォルダ</h3>
        <FolderSelect folders={folders} value={folderId} onChange={setFolderId} />

        <button className="btn primary wide" onClick={save} disabled={draft.selected.length === 0}>
          {editing ? '更新する' : '単語帳に登録する'}
        </button>
      </section>
    );
  }

  // ---------- ステップ1: 単語の入力 ----------
  const trimmed = input.trim();
  const exactInDict = suggestions.some((s) => s[0].toLowerCase() === trimmed.toLowerCase());
  return (
    <section className="panel">
      <h2 className="title">単語・表現を追加する</h2>
      {saved && <p className="ok-text">{saved}</p>}
      <input
        className="field big"
        placeholder="英単語を入力（例: abandon）"
        value={input}
        autoFocus
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        onChange={(e) => {
          setInput(e.target.value);
          setSaved('');
        }}
      />

      {duplicate && (
        <div className="warning">
          <p>
            この単語は「{duplicate.meanings.join('、')}」の意味で登録されています
          </p>
          <button className="btn" onClick={() => onEdit(duplicate)}>
            別の意味を追加・編集する
          </button>
        </div>
      )}

      <ul className="suggest">
        {suggestions.map((s) => (
          <li key={s[0]}>
            <button onClick={() => pick(s)}>
              <span className="s-word">{s[0]}</span>
              <span className="s-mean">{splitMeanings(s[1]).slice(0, 2).join(' / ')}</span>
            </button>
          </li>
        ))}
      </ul>

      {trimmed && !duplicate && !exactInDict && (
        <button className="btn wide" onClick={pickManual}>
          「{trimmed}」を手入力で登録する
        </button>
      )}
      {!trimmed && <p className="muted">入力を始めると、まだ登録していない単語の候補が表示される。熟語や定型表現は手入力で登録できる。</p>}
    </section>
  );
}
