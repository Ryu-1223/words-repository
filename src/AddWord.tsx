import { useEffect, useMemo, useRef, useState } from 'react';
import { examplesFor, isPhrase, lookup, splitMeanings, suggest } from './dict';
import ExampleField, { type ExampleValue } from './ExampleField';
import { FolderSelect, useFolders } from './Folders';
import { aiAvailable, readPhotoWords, saveWord } from './store';
import { canSpeak, speak } from './speech';
import { LEVEL_LABEL, normalizeTerm, pairSource, wordId, type DictEntry, type ExamplePair, type Role, type Word } from './types';

// 重複を調べるための鍵: 大文字小文字・空白の数・引用符の違いを無視する
const termKey = (word: string) => wordId(normalizeTerm(word));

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
  // まとめて追加: 1行1語で入力した単語を順番に登録する
  const [bulkMode, setBulkMode] = useState(false); // 入力欄をまとめて追加用に切り替える
  const [bulkText, setBulkText] = useState('');
  // 写真から読み取った語(チェックを外した語はまとめて追加に入れない)
  const [photo, setPhoto] = useState<{ words: string[] } | 'reading' | { error: string } | null>(null);
  const photoInput = useRef<HTMLInputElement>(null); // 撮った写真を選ぶ
  const cameraInput = useRef<HTMLInputElement>(null); // その場でカメラを開いて撮る
  const [bulk, setBulk] = useState<{ list: string[]; index: number; added: number; skipped: string[] } | null>(null);
  // 登録先フォルダ(編集時は元のフォルダ。新規は直前に選んだフォルダを引き継ぐ)
  const [folderId, setFolderId] = useState<string | null>(editing?.folderId ?? null);

  // 登録済み単語の索引
  const registered = useMemo(() => new Map(words.map((w) => [termKey(w.word), w])), [words]);
  const registeredSet = useMemo(() => new Set(words.map((w) => termKey(w.word))), [words]);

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

  const duplicate = input.trim() ? registered.get(termKey(input)) : undefined;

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
          ? { ...d, choices, example: d.example.source === 'wordnet' || !d.example.en ? { en: choices[0][0], ja: choices[0][1], source: pairSource(choices[0]) } : d.example }
          : d,
      );
    });
  };
  // 辞書に無い単語・熟語・表現を手入力で登録する
  const pickManual = (word = normalizeTerm(input)) => {
    setSaved('');
    setDraft({ word, candidates: [], selected: [], ipa: '', kana: '', example: { en: '', ja: '' }, choices: [] });
  };

  // まとめて追加: i 番目の単語を開く(辞書にあれば候補から、無ければ手入力で)。最後まで行ったら結果を出す
  const openBulk = async (b: { list: string[]; index: number; added: number; skipped: string[] }) => {
    if (b.index >= b.list.length) {
      setBulk(null);
      setDraft(null);
      setSaved(`まとめて追加: ${b.added} 語を登録した` + (b.skipped.length ? `（飛ばした: ${b.skipped.join(', ')}）` : ''));
      return;
    }
    setBulk(b);
    const w = b.list[b.index];
    const e = await lookup(w);
    if (e) pick(e);
    else pickManual(w);
  };
  // 入力を1語ずつに分け、重複と登録済みを除く
  const parseBulk = (text: string) => {
    const seen = new Set<string>();
    const list: string[] = [];
    const skipped: string[] = [];
    // 区切りは改行・カンマ・読点・セミコロン。空白では分けない(「look up to」は1つの熟語として扱う)
    for (const line of text.split(/\n|,|、|;/)) {
      // 表計算ソフトから貼った「give up<TAB>あきらめる」や「give up あきらめる」は、英語の部分だけを使う
      const w = normalizeTerm(line.split('\t')[0].replace(/[\u3040-\u30ff\u3400-\u9fff\uff01-\uff5e].*$/, ''));
      if (!w || seen.has(termKey(w))) continue;
      seen.add(termKey(w));
      if (registered.has(termKey(w))) skipped.push(w); // 登録済みは飛ばす
      else list.push(w);
    }
    return { list, skipped };
  };
  const startBulk = () => {
    const { list, skipped } = parseBulk(bulkText);
    setBulkText('');
    setBulkMode(false);
    void openBulk({ list, index: 0, added: 0, skipped });
  };
  // 写真を選んだら読み取り、登録済み・重複を除いた語の一覧を出す
  const onPhoto = async (file: File | undefined) => {
    if (!file) return;
    setBulkMode(true);
    setPhoto('reading');
    try {
      const words = await readPhotoWords(file);
      setPhoto({ words });
    } catch (e) {
      setPhoto({ error: e instanceof Error ? e.message : String(e) });
    }
  };
  // チェックした語を、まとめて追加の入力欄に足す
  const usePhotoWords = (words: string[]) => {
    setBulkText((t) => [t.trim(), ...words].filter(Boolean).join('\n'));
    setPhoto(null);
  };
  const bulkParsed = parseBulk(bulkText);
  const bulkLines = bulkParsed.list.length;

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
      id: editing?.id ?? wordId(normalizeTerm(draft.word)),
      word: normalizeTerm(draft.word),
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
      folderId: folderId ?? null, // 存在しないフォルダを指す場合は表示側(inFolder)で未分類として扱う
    };
    await saveWord(uid, word);
    if (bulk && !editing) {
      void openBulk({ ...bulk, index: bulk.index + 1, added: bulk.added + 1 });
      return;
    }
    setSaved(`「${word.word}」を${editing ? '更新' : '登録'}した`);
    setDraft(null);
    setInput('');
    onDone();
  };

  // ---------- ステップ2: 意味の選択と詳細 ----------
  if (draft) {
    return (
      <section className="panel">
        {bulk ? (
          <div className="bulk-head">
            <span>
              まとめて追加 {bulk.index + 1} / {bulk.list.length}
            </span>
            <button className="link" onClick={() => void openBulk({ ...bulk, index: bulk.index + 1, skipped: [...bulk.skipped, draft.word] })}>
              この語を飛ばす →
            </button>
            <button className="link danger-text" onClick={() => void openBulk({ ...bulk, index: bulk.list.length })}>
              やめる
            </button>
          </div>
        ) : (
          <button
            className="link"
            onClick={() => {
              setDraft(null);
              if (editing) onDone();
            }}
          >
            ← {editing ? '編集をやめる' : '単語を選び直す'}
          </button>
        )}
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
        <FolderSelect uid={uid} folders={folders} value={folderId} onChange={setFolderId} />

        <button className="btn primary wide" onClick={save} disabled={draft.selected.length === 0}>
          {editing ? '更新する' : bulk ? (bulk.index + 1 < bulk.list.length ? '登録して次へ' : '登録して終わる') : '単語帳に登録する'}
        </button>
      </section>
    );
  }

  // ---------- ステップ1: 単語の入力 ----------
  const trimmed = normalizeTerm(input);
  const exactInDict = suggestions.some((s) => s[0].toLowerCase() === trimmed.toLowerCase());
  return (
    <section className="panel">
      <div className="list-head">
        <h2 className="title">単語・表現を追加する</h2>
        <span className="row">
          {aiAvailable && uid && (
            <>
              <button className="link small" onClick={() => cameraInput.current?.click()}>
                📷 カメラ
              </button>
              <button className="link small" onClick={() => photoInput.current?.click()}>
                🖼 写真から
              </button>
            </>
          )}
          <button className="link small" onClick={() => setBulkMode(!bulkMode)}>
            {bulkMode ? '1語ずつ追加' : 'まとめて追加'}
          </button>
        </span>
        {/* capture="environment" でスマホの背面カメラをその場で開く(パソコンでは写真を選ぶ画面になる) */}
        <input
          ref={cameraInput}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => {
            void onPhoto(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        {/* 端末に保存してある写真を選ぶ */}
        <input
          ref={photoInput}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            void onPhoto(e.target.files?.[0]);
            e.target.value = ''; // 同じ写真をもう一度選べるようにする
          }}
        />
      </div>
      {photo === 'reading' && <p className="muted photo-status">写真を読み取り中…（10秒ほどかかる）</p>}
      {photo && typeof photo === 'object' && 'error' in photo && (
        <p className="warn-text small photo-status">
          {photo.error}{' '}
          <button className="link small" onClick={() => setPhoto(null)}>
            閉じる
          </button>
        </p>
      )}
      {photo && typeof photo === 'object' && 'words' in photo && (
        <PhotoPick
          words={photo.words}
          registered={(w) => registered.has(termKey(w))}
          onCancel={() => setPhoto(null)}
          onUse={usePhotoWords}
        />
      )}
      {saved && <p className="ok-text">{saved}</p>}
      {bulkMode && (
        <>
          <textarea
            className="field bulk-input"
            rows={6}
            placeholder={'1行に1つずつ入力（例）\nabandon\nlook up to\nin spite of'}
            value={bulkText}
            autoFocus
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => setBulkText(e.target.value)}
          />
          <p className="muted small">
            熟語は空白を入れたまま1行に書く。入力した順に、意味を選んで登録していく。登録済みのものは飛ばす。
            {bulkParsed.skipped.length > 0 && `（登録済み: ${bulkParsed.skipped.join(', ')}）`}
          </p>
          <button className="btn primary wide" disabled={bulkLines === 0} onClick={startBulk}>
            {bulkLines} 語を順番に登録する
          </button>
        </>
      )}
      {!bulkMode && (<>
      <input
        className="field big"
        placeholder="英単語・熟語を入力（例: give up）"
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
            「{duplicate.word}」は「{duplicate.meanings.join('、')}」の意味で登録されています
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
              <span className="s-word">
                {s[0]}
                {/* 定番熟語は「熟語・標準」のようにレベルも出す(大学受験の目安) */}
                {isPhrase(s[0]) && <span className="kind-tag">{s[6] ? `熟語・${LEVEL_LABEL[s[6]]}` : '熟語'}</span>}
              </span>
              <span className="s-mean">{splitMeanings(s[1]).slice(0, 2).join(' / ')}</span>
            </button>
          </li>
        ))}
      </ul>

      {trimmed && !duplicate && !exactInDict && (
        <button className="btn wide" onClick={() => pickManual()}>
          「{trimmed}」を手入力で登録する
        </button>
      )}
      {!trimmed && <p className="muted">入力を始めると、まだ登録していない単語・熟語の候補が表示される。熟語は2語目以降（例: spite → in spite of）からでも探せる。辞書に無い表現は手入力で登録できる。</p>}
      </>)}
    </section>
  );
}

// 写真から読み取った語の一覧。不要な語のチェックを外してから、まとめて追加に入れる
function PhotoPick({
  words,
  registered,
  onCancel,
  onUse,
}: {
  words: string[];
  registered: (w: string) => boolean;
  onCancel: () => void;
  onUse: (words: string[]) => void;
}) {
  const fresh = words.filter((w) => !registered(w));
  const done = words.filter(registered);
  const [off, setOff] = useState<Set<string>>(new Set());
  const chosen = fresh.filter((w) => !off.has(w));
  const toggle = (w: string) =>
    setOff((s) => {
      const n = new Set(s);
      if (n.has(w)) n.delete(w);
      else n.add(w);
      return n;
    });
  return (
    <div className="photo-pick">
      {words.length === 0 ? (
        <p className="muted">英単語を見つけられなかった。単語帳のページが大きく、明るく写るように撮り直してほしい。</p>
      ) : (
        <>
          <p className="small">
            {words.length} 語を読み取った。要らない語はタップして外す。
            {done.length > 0 && <span className="muted">（登録済みの {done.length} 語は除いた）</span>}
          </p>
          <div className="chips">
            {fresh.map((w) => (
              <button key={w} className={off.has(w) ? 'chip' : 'chip on'} onClick={() => toggle(w)}>
                {w}
              </button>
            ))}
          </div>
        </>
      )}
      <div className="row end">
        <button className="btn" onClick={onCancel}>
          やめる
        </button>
        <button className="btn primary" disabled={chosen.length === 0} onClick={() => onUse(chosen)}>
          {chosen.length} 語をまとめて追加に入れる
        </button>
      </div>
    </div>
  );
}
