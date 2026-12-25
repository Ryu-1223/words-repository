import { useMemo, useState } from 'react';
import { aiAvailable, deleteWord, deleteWords, generateExample, moveWords, saveWord } from './store';
import { findSimilar } from './similar';
import { canSpeak, speak } from './speech';
import { effectiveLevel, isDue, stored } from './srs';
import LevelMeter, { StageSummary } from './LevelMeter';
import Credits from './Credits';
import { FolderChips, FolderManager, FolderSelect, inFolder, useFolders, type FolderFilter } from './Folders';
import GoalCard from './GoalCard';
import { isPhrase, normalizeTerm, type GoalStats, type Role, type Word } from './types';

interface Props {
  words: Word[];
  uid: string | null;
  viewer?: Role; // 見ている人の役割(講師なら追加者の区別などを強調する)
  goal?: GoalStats; // 毎日の目標の記録
  showGoal?: boolean; // 毎日の目標カードを出す(生徒の画面)
  onEdit: (w: Word) => void;
  onAdd: () => void;
}

export default function WordList({ words, uid, viewer = 'student', goal, showGoal = false, onEdit, onAdd }: Props) {
  const [query, setQuery] = useState('');
  const [byFilter, setByFilter] = useState<'all' | Role>('all'); // 追加者で絞り込み
  const [sort, setSort] = useState<'new' | 'level'>('new'); // 並び順: 新しい順 / 理解度が低い順
  const [openId, setOpenId] = useState<string | null>(null);
  const [showCredits, setShowCredits] = useState(false); // クレジット画面
  const folders = useFolders(uid);
  const [folder, setFolder] = useState<FolderFilter>('all'); // フォルダで絞り込み
  const [manage, setManage] = useState(false); // フォルダ管理シート
  const [selecting, setSelecting] = useState(false); // 複数選択モード
  const [picked, setPicked] = useState<Set<string>>(new Set()); // 選んだ単語の ID
  const [moveTo, setMoveTo] = useState<string | null>(null); // 移動先フォルダ
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState('');
  const [kind, setKind] = useState<'all' | 'word' | 'phrase'>('all'); // 単語だけ / 熟語だけ

  // 新しく登録した順に並べ、英語・日本語のどちらでも絞り込めるようにする
  const shown = useMemo(() => {
    const q = normalizeTerm(query).toLowerCase();
    return words
      .filter((w) => !q || w.word.toLowerCase().includes(q) || w.meanings.some((m) => m.includes(q)))
      .filter((w) => byFilter === 'all' || (w.addedBy ?? 'student') === byFilter)
      .filter((w) => inFolder(w, folder, folders))
      .filter((w) => kind === 'all' || (kind === 'phrase') === isPhrase(w.word))
      .sort((a, b) =>
        sort === 'level' ? effectiveLevel(a) - effectiveLevel(b) || b.createdAt - a.createdAt : b.createdAt - a.createdAt,
      );
  }, [words, query, byFilter, sort, folder, folders, kind]);
  // 熟語が1つも無い人には「単語 / 熟語」の切り替えを出さない
  const phraseCount = words.filter((w) => isPhrase(w.word)).length;
  const teacherCount = words.filter((w) => w.addedBy === 'teacher').length;
  // 追加者の表示: 講師の画面では両方、生徒の画面では講師が追加したものだけ印を付ける
  const addedLabel = (w: Word) =>
    w.addedBy === 'teacher' ? '先生が追加' : viewer === 'teacher' ? '生徒が追加' : '';

  const folderName = (w: Word) => folders.find((f) => f.id === w.folderId)?.name ?? '';

  const open = words.find((w) => w.id === openId) ?? null;
  const similar = useMemo(() => (open ? findSimilar(open, words) : []), [open, words]);

  if (words.length === 0) {
    return (
      <section className="panel empty">
        <p className="empty-lead">まだ単語が登録されていない</p>
        <p className="muted">
          {viewer === 'teacher' ? '生徒に覚えてほしい単語を追加できる。' : '授業や自習でメモした、知らなかった単語を登録するところから始める。'}
        </p>
        <button className="btn primary" onClick={onAdd}>
          単語・表現を追加する
        </button>
        <button className="link credit" onClick={() => setShowCredits(true)}>
          クレジットとライセンス
        </button>
        {showCredits && <Credits onClose={() => setShowCredits(false)} />}
      </section>
    );
  }

  return (
    <section className="panel">
      {showGoal && <GoalCard goal={goal} editable={viewer !== 'teacher'} uid={uid} />}
      <div className="list-head">
        <h2 className="title">単語帳</h2>
        <span className="muted">{words.length} 語</span>
        <button
          className="link small"
          onClick={() => {
            setSelecting(!selecting);
            setPicked(new Set());
          }}
        >
          {selecting ? '選択をやめる' : '選択'}
        </button>
      </div>
      <FolderChips words={words} folders={folders} value={folder} onChange={setFolder} />
      <div className="list-tools">
        <button className="link small" onClick={() => setManage(true)}>
          フォルダを管理
        </button>
      </div>
      <StageSummary words={words.filter((w) => inFolder(w, folder, folders))} />
      <input className="field" placeholder="単語・意味で検索" value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="seg small-seg">
        <button className={sort === 'new' ? 'on' : ''} onClick={() => setSort('new')}>
          新しい順
        </button>
        <button className={sort === 'level' ? 'on' : ''} onClick={() => setSort('level')}>
          理解度が低い順
        </button>
      </div>
      {phraseCount > 0 && (
        <div className="seg small-seg">
          {(['all', 'word', 'phrase'] as const).map((k) => (
            <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
              {k === 'all' ? `すべて ${words.length}` : k === 'word' ? `単語 ${words.length - phraseCount}` : `熟語 ${phraseCount}`}
            </button>
          ))}
        </div>
      )}
      {(viewer === 'teacher' || teacherCount > 0) && (
        <div className="seg small-seg">
          {(['all', 'teacher', 'student'] as const).map((f) => (
            <button key={f} className={byFilter === f ? 'on' : ''} onClick={() => setByFilter(f)}>
              {f === 'all' ? `すべて ${words.length}` : f === 'teacher' ? `先生が追加 ${teacherCount}` : `生徒が追加 ${words.length - teacherCount}`}
            </button>
          ))}
        </div>
      )}
      {/* 複数選択の操作バー: フォルダへ移動・削除 */}
      {selecting && (
        <div className="select-bar">
          <div className="select-bar-top">
            <b>{picked.size} 語を選択中</b>
            <button
              className="link small"
              onClick={() => setPicked(picked.size === shown.length ? new Set() : new Set(shown.map((w) => w.id)))}
            >
              {picked.size === shown.length && shown.length > 0 ? 'すべて外す' : `表示中の ${shown.length} 語をすべて選ぶ`}
            </button>
          </div>
          <div className="row">
            <div className="grow">
              <FolderSelect uid={uid} folders={folders} value={moveTo} onChange={setMoveTo} />
            </div>
            <button
              className="btn"
              disabled={picked.size === 0}
              onClick={() => {
                void moveWords(uid, [...picked], moveTo);
                setPicked(new Set());
              }}
            >
              へ移動
            </button>
            <button
              className="btn danger"
              disabled={picked.size === 0}
              onClick={() => {
                if (confirm(`選んだ ${picked.size} 語を単語帳から削除する？`)) {
                  void deleteWords(uid, [...picked]);
                  setPicked(new Set());
                }
              }}
            >
              削除
            </button>
          </div>
        </div>
      )}
      <ul className="word-list">
        {shown.map((w) => (
          <li key={w.id}>
            <button
              className={selecting ? (picked.has(w.id) ? 'selectable on' : 'selectable') : ''}
              onClick={() => {
                if (selecting) {
                  // 選択モード: タップで選ぶ/外す
                  const next = new Set(picked);
                  if (next.has(w.id)) next.delete(w.id);
                  else next.add(w.id);
                  setPicked(next);
                  return;
                }
                setOpenId(w.id);
                setAiError('');
              }}
            >
              {selecting && <span className="check" aria-hidden>{picked.has(w.id) ? '✓' : ''}</span>}
              <span className="w-word">
                {w.word}
                {isPhrase(w.word) && <span className="kind-tag">熟語</span>}
                {addedLabel(w) && <span className={w.addedBy === 'teacher' ? 'by teacher' : 'by'}>{addedLabel(w)}</span>}
                {folder === 'all' && folderName(w) && <span className="folder-badge">{folderName(w)}</span>}
              </span>
              <span className="w-mean">{w.meanings.join('、')}</span>
              <LevelMeter level={effectiveLevel(w)} compact />
            </button>
          </li>
        ))}
      </ul>
      {shown.length === 0 && <p className="muted">該当する単語は無い</p>}


      {/* 単語の詳細(下から出るシート) */}
      {open && (
        <div className="sheet-back" onClick={() => setOpenId(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="headword-row">
              <h2 className="headword">{open.word}</h2>
              {canSpeak && (
                <button className="icon-btn" aria-label="発音を聞く" onClick={() => speak(open.word)}>
                  🔊
                </button>
              )}
            </div>
            <p className="pron">
              {open.ipa && <span>/{open.ipa}/</span>}
              {open.kana && <span>{open.kana}</span>}
            </p>
            <ul className="meanings">
              {open.meanings.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
            {open.example && (
              <div>
                <p className="example">
                  {open.example}
                  {canSpeak && (
                    <button className="icon-btn small" aria-label="例文を聞く" onClick={() => speak(open.example)}>
                      🔊
                    </button>
                  )}
                </p>
                {open.exampleJa && <p className="example-ja">{open.exampleJa}</p>}
                {open.exampleSource === 'tatoeba' && <p className="credit">例文: Tatoeba (CC BY 2.0 FR)</p>}
                {open.exampleSource === 'ai' && <p className="credit">AI で作った例文（Gemini）</p>}
                {open.exampleSource === 'app' && <p className="credit">例文: このアプリで作成</p>}
              </div>
            )}
            {/* AI で例文を作る(生成済みの単語では出さない) */}
            {aiAvailable && open.exampleSource !== 'ai' && (
              <button
                className="btn ai"
                disabled={aiBusy}
                onClick={async () => {
                  setAiBusy(true);
                  setAiError('');
                  try {
                    const ex = await generateExample(open.word, open.meanings);
                    await saveWord(uid, { ...open, example: ex.en, exampleJa: ex.ja, exampleSource: 'ai' });
                  } catch (e) {
                    setAiError((e as Error).message);
                  } finally {
                    setAiBusy(false);
                  }
                }}
              >
                {aiBusy ? '例文を作っています…' : open.example ? '✨ AI で例文を作り直す' : '✨ AI で例文を作る'}
              </button>
            )}
            {aiError && <p className="warn-text small">{aiError}</p>}
            {similar.length > 0 && (
              <>
                <h3 className="label">似ている登録済み単語</h3>
                <div className="chips">
                  {similar.map((s) => (
                    <button key={s.word.id} className="chip" onClick={() => setOpenId(s.word.id)}>
                      {s.word.word}
                      <small>{s.reason}</small>
                    </button>
                  ))}
                </div>
              </>
            )}
            {folderName(open) && <p className="muted small">フォルダ: {folderName(open)}</p>}
            <div className="level-detail">
              <span>理解度 Lv {effectiveLevel(open)} / 7</span>
              <LevelMeter level={effectiveLevel(open)} />
            </div>
            <p className="muted stats">
              学習記録: 正解 {open.correct} 回 / 間違い {open.wrong} 回
              {open.lastStudiedAt > 0 && (
                <>
                  {' '}
                  / 最終学習 {new Date(open.lastStudiedAt).toLocaleDateString('ja-JP')} / 次の復習{' '}
                  {isDue(open) ? '今日' : new Date(stored(open).dueAt).toLocaleDateString('ja-JP')}
                </>
              )}
            </p>
            <div className="row end">
              <button
                className="btn danger"
                onClick={() => {
                  if (confirm(`「${open.word}」を単語帳から削除する？`)) {
                    void deleteWord(uid, open.id);
                    setOpenId(null);
                  }
                }}
              >
                削除
              </button>
              <button className="btn" onClick={() => onEdit(open)}>
                編集
              </button>
              <button className="btn primary" onClick={() => setOpenId(null)}>
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}
      <p className="credit footer">
        辞書: EJDict (CC0)・日本語 WordNet / 発音: ipa-dict (MIT) / 例文: Tatoeba (CC BY 2.0 FR)・WordNet・AI (Gemini)
        <br />
        <button className="link" onClick={() => setShowCredits(true)}>
          クレジットとライセンスを見る
        </button>
      </p>
      {showCredits && <Credits onClose={() => setShowCredits(false)} />}
      {manage && <FolderManager uid={uid} folders={folders} words={words} onClose={() => setManage(false)} />}
    </section>
  );
}
