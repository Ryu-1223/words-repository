import { effectiveScope, loadPrefs, savePrefs, type Kind } from './studyPrefs';
import { PushPrompt } from './PushSection';
import { useEffect, useMemo, useRef, useState } from 'react';
import { saveGoal, saveWord } from './store';
import { recordSet } from './goal';
import GoalCard from './GoalCard';
import LevelMeter from './LevelMeter';
import { inFolder, useFolders, type FolderFilter } from './Folders';
import { findSimilar } from './similar';
import { canSpeak, speak } from './speech';
import { effectiveLevel, isNew, isReview, isWeak, nextState, outcomeOf, pickDeck, stageOf } from './srs';
import type { GoalStats, Word } from './types';

interface Props {
  words: Word[];
  uid: string | null;
  goal?: GoalStats; // 毎日の目標の記録
  onAdd: () => void;
}

const DECK_SIZE = 5; // 1区切りの枚数
const SWIPE_THRESHOLD = 90; // これ以上横に動かして離すとスワイプ確定 (px)
// 忘却を反映した現在のレベル
const levelNow = (w: Word) => effectiveLevel(w);

// 出題の種類: おまかせ(5枚のうち期限の来た復習を最大3枚 + 新しい単語を最低2枚。srs.ts の pickDeck) / 今日の復習だけ / 苦手だけ / 新しい単語だけ
const KIND_LABEL: Record<Kind, string> = { auto: 'おまかせ', review: '今日の復習だけ', weak: '苦手だけ', new: '新しい単語だけ' };
const KIND_FILTER: Record<Kind, (w: Word) => boolean> = { auto: () => true, review: (w) => isReview(w), weak: (w) => isWeak(w), new: isNew };

export default function Study({ words, uid, goal, onAdd }: Props) {
  const [queue, setQueue] = useState<Word[] | null>(null); // null = 開始前
  const [total, setTotal] = useState(0);
  const [missed, setMissed] = useState<Map<string, number>>(new Map()); // 1回でも間違えた単語と、やり直し(左スワイプ)の回数
  const [ups, setUps] = useState<{ id: string; word: string; from: number; to: number; retries: number }[]>([]); // このセッションの結果とレベル変化
  const [practice, setPractice] = useState(false); // 「間違えた単語だけもう一周」の練習(理解度・目標には数えない)
  const [openId, setOpenId] = useState<string | null>(null); // 結果から開いた単語の詳細
  const [flipped, setFlipped] = useState(false);
  const folders = useFolders(uid);
  // 出題範囲(フォルダ)と出題の種類は前回の選択を引き継ぐ(src/studyPrefs.ts)
  const [prefs, setPrefs] = useState(() => loadPrefs(uid));
  useEffect(() => setPrefs(loadPrefs(uid)), [uid]); // アカウント・生徒が変わったら、その人の前回の選択
  const update = (p: Partial<typeof prefs>) => {
    const next = { ...prefs, ...p };
    setPrefs(next);
    savePrefs(uid, next);
  };
  // 前回のフォルダが削除されていたら「すべての単語」として扱う
  const scope: FolderFilter = effectiveScope(prefs.scope, folders);
  const kind: Kind = prefs.kind;
  const setScope = (v: string) => update({ scope: v });
  const setKind = (v: Kind) => update({ kind: v });
  const inScope = words.filter((w) => inFolder(w, scope, folders)); // フォルダで絞った単語
  const pool = inScope.filter(KIND_FILTER[kind]);
  const [dx, setDx] = useState(0); // ドラッグ中の横移動量
  const [leaving, setLeaving] = useState<'left' | 'right' | null>(null); // 飛んでいくアニメーション中
  const drag = useRef<{ x: number; y: number; dx: number; moved: boolean } | null>(null);

  const current = queue?.[0] ?? null;

  // ---------- 発音の自動再生 ----------
  // カードが1枚出るたびに shown を1増やし、その回の発音を1回だけ再生する
  // (間違えて同じカードが後ろから戻ってきたときも、出るたびに1回)。
  // 裏返し・スワイプの途中では再生しない。🔊 ボタンは speak() が前の読み上げを止めてから読むので重ならない
  const [shown, setShown] = useState(0);
  const spoken = useRef(-1); // 最後に自動再生した shown
  const autoSpeak = canSpeak && prefs.autoSpeak;
  useEffect(() => {
    if (!autoSpeak || !current || leaving || spoken.current === shown) return;
    spoken.current = shown;
    speak(current.word);
  }, [autoSpeak, current, shown, leaving]);
  // 学習画面を離れたら読み上げを止める
  useEffect(() => () => canSpeak ? window.speechSynthesis.cancel() : undefined, []);
  // 「学習を始める」などのボタンを押した処理の中で最初のカードを読む。
  // iPhone の Safari などは、利用者の操作の中で一度読み上げないと、その後の自動の読み上げを許さないため
  const beginDeck = (deck: Word[]) => {
    const next = shown + 1;
    setShown(next);
    if (autoSpeak && deck[0]) {
      spoken.current = next;
      speak(deck[0].word);
    }
  };
  const similar = useMemo(() => (current ? findSimilar(current, words, 3) : []), [current, words]);

  const start = () => {
    const deck = pickDeck(pool, DECK_SIZE);
    beginDeck(deck);
    setQueue(deck);
    setTotal(deck.length);
    setMissed(new Map());
    setUps([]);
    setPractice(false);
    setFlipped(false);
  };

  // 間違えた単語だけもう一周: 同じ日に理解度を二重に動かさないよう、練習として扱う
  const retryMissed = () => {
    const deck = words.filter((w) => missed.has(w.id));
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    beginDeck(deck);
    setQueue(deck);
    setTotal(deck.length);
    setMissed(new Map());
    setUps([]);
    setPractice(true);
    setFlipped(false);
  };

  // スワイプ確定後の処理。右 = 正解で山から除く、左 = 不正解で一番後ろへ回す
  const decide = (dir: 'left' | 'right') => {
    if (!queue || !current || leaving) return;
    setLeaving(dir);
    setTimeout(() => {
      if (dir === 'right' && practice) {
        // 練習: 記録は変えずに山から除くだけ
        setUps([...ups, { id: current.id, word: current.word, from: levelNow(current), to: levelNow(current), retries: missed.get(current.id) ?? 0 }]);
        setQueue(queue.slice(1));
      } else if (dir === 'right') {
        // 1回目で正解なら correct、途中で間違えていたら wrong を加算し、理解度レベルと次の復習日を更新する
        // 表のまま右スワイプ(意味を見ずに即答)は、裏を見てからの正解より大きく上げる。やり直しは1回か2回以上かで分ける
        const retries = missed.get(current.id) ?? 0;
        const wasMissed = retries > 0;
        const now = Date.now();
        const next = nextState(current, outcomeOf(retries, flipped), now);
        setUps([...ups, { id: current.id, word: current.word, from: levelNow(current), to: next.level, retries }]);
        void saveWord(uid, {
          ...current,
          correct: current.correct + (wasMissed ? 0 : 1),
          wrong: current.wrong + (wasMissed ? 1 : 0),
          lastStudiedAt: now,
          level: next.level,
          dueAt: next.dueAt,
        });
        setQueue(queue.slice(1));
        if (queue.length === 1) void saveGoal(uid, recordSet(goal)); // 全カード完了 = 1セット(1日の目標は自分で決めたセット数。goal.ts の goalTarget)
      } else {
        setMissed(new Map(missed).set(current.id, (missed.get(current.id) ?? 0) + 1));
        setQueue([...queue.slice(1), current]);
      }
      setFlipped(false);
      setDx(0);
      setLeaving(null);
      setShown((n) => n + 1); // 次のカード(または後ろへ回した同じカード)が出る
    }, 220);
  };

  // ---------- ポインタ操作(タップでめくる / 表でも裏でも左右にスワイプで判定) ----------
  // タップとスワイプの区別: 指がほぼ動かずに離れたらタップ、横に一定以上動いたらスワイプ
  const TAP_SLOP = 10; // これ以下の移動ならタップ扱い (px)
  const onDown = (e: React.PointerEvent) => {
    if (leaving || !e.isPrimary) return;
    drag.current = { x: e.clientX, y: e.clientY, dx: 0, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const mx = e.clientX - d.x;
    const my = e.clientY - d.y;
    if (Math.abs(mx) > TAP_SLOP || Math.abs(my) > TAP_SLOP) d.moved = true;
    d.dx = mx;
    setDx(mx);
  };
  const onUp = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    if (!d.moved) {
      // タップ: 表裏をめくる
      setFlipped((f) => !f);
      setDx(0);
    } else if (Math.abs(d.dx) > SWIPE_THRESHOLD) {
      // スワイプ: 表のままでも判定する(右=正解、左=間違い)
      decide(d.dx > 0 ? 'right' : 'left');
    } else {
      setDx(0); // 動きが小さい・縦方向だけなら元に戻す
    }
  };
  // ブラウザがジェスチャーを横取りした(縦スクロール等)ときは、めくらずに元へ戻す
  const onCancel = () => {
    drag.current = null;
    setDx(0);
  };

  // ---------- 開始前 ----------
  if (words.length === 0) {
    return (
      <section className="panel empty">
        <p className="empty-lead">学習できる単語がまだ無い</p>
        <button className="btn primary" onClick={onAdd}>
          単語・表現を追加する
        </button>
      </section>
    );
  }
  const reviewCount = inScope.filter((w) => isReview(w)).length;
  const newCount = inScope.filter(isNew).length;
  const weakCount = inScope.filter((w) => isWeak(w)).length;
  if (!queue) {
    return (
      <section className="panel empty">
        <GoalCard goal={goal} editable uid={uid} />
        <h2 className="title">カード学習</h2>
        {folders.length > 0 && (
          <label className="scope">
            出題範囲
            <select className="field" value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="all">すべての単語（{words.length}）</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}（{words.filter((w) => inFolder(w, f.id, folders)).length}）
                </option>
              ))}
              <option value="none">未分類（{words.filter((w) => inFolder(w, 'none', folders)).length}）</option>
            </select>
          </label>
        )}
        <label className="scope">
          出題
          <select className="field" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
            <option value="auto">{KIND_LABEL.auto}（{inScope.length}）</option>
            <option value="review">{KIND_LABEL.review}（{reviewCount}）</option>
            <option value="weak">{KIND_LABEL.weak}（{weakCount}）</option>
            <option value="new">{KIND_LABEL.new}（{newCount}）</option>
          </select>
        </label>
        <p className="due-count">
          今日の復習 <b>{reviewCount}</b> 語 <span className="muted">／ 未学習 {newCount} 語</span>
        </p>
        {pool.length === 0 && <p className="warn-text small">この条件に当てはまる単語は無い</p>}
        <p className="muted">
          {Math.min(DECK_SIZE, pool.length)} 枚で一区切り。表の英語を見て意味を考え、タップで裏返して答え合わせをする。
          合っていたら右、間違っていたら左へスワイプ。自信がある単語は裏返さずにそのままスワイプしてもよい（理解度が大きく上がる）。全部のカードが無くなるまで繰り返す。
        </p>
        {canSpeak && (
          <label className="check-row small">
            <input type="checkbox" checked={prefs.autoSpeak} onChange={(e) => update({ autoSpeak: e.target.checked })} />
            カードが出たら発音を自動で再生する
          </label>
        )}
        <button className="btn primary" onClick={start} disabled={pool.length === 0}>
          学習を始める
        </button>
      </section>
    );
  }
  // ---------- 完了 ----------
  if (!current) {
    return (
      <section className="panel empty">
        <p className="empty-lead">
          {practice ? `練習 ${total} 枚 完了` : `${total} 枚すべて完了`}
        </p>
        {practice ? <p className="muted small">練習なので理解度と毎日の目標は変わらない</p> : <GoalCard goal={goal} compact />}
        {/* 1セット終えたところで、まだなら復習の通知をすすめる */}
        {!practice && uid && <PushPrompt uid={uid} />}
        <p className="muted">
          1回目で正解: {total - missed.size} 枚 / やり直した: {missed.size} 枚
        </p>
        {/* 結果: タップで単語の詳細を開ける */}
        <ul className="level-changes">
          {ups.map((u) => (
            <li key={u.id}>
              <button className="result-row" onClick={() => setOpenId(u.id)}>
                <span>
                  {u.word}
                  {u.retries > 0 && <small className="retry-mark">{u.retries >= 2 ? `やり直し×${u.retries}` : 'やり直し'}</small>}
                </span>
                <span className={u.to > u.from ? 'up' : u.to < u.from ? 'down' : ''}>
                  {practice ? stageOf(u.to).label : `Lv ${u.from} → ${u.to}（${stageOf(u.to).label}）`}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {missed.size > 0 && (
          <button className="btn wide-ish" onClick={retryMissed}>
            間違えた {missed.size} 語だけもう一周
          </button>
        )}
        <button className="btn primary" onClick={start} disabled={pool.length === 0}>
          次の{Math.min(DECK_SIZE, pool.length)}枚へ
        </button>
        {openId && <ResultSheet word={words.find((w) => w.id === openId) ?? null} onClose={() => setOpenId(null)} />}
      </section>
    );
  }

  // ---------- 学習中 ----------
  const offset = leaving ? (leaving === 'right' ? 500 : -500) : dx;
  const hint = dx > 30 || leaving === 'right' ? 'right' : dx < -30 || leaving === 'left' ? 'left' : '';
  return (
    <section className="study">
      <div className="progress">
        <div className="progress-bar">
          <div style={{ width: `${((total - queue.length) / total) * 100}%` }} />
        </div>
        <span>
          {practice && <small className="practice-tag">練習</small>}残り {queue.length} 枚
        </span>
      </div>

      <div className="card-area">
        {/* 次のカードが下に重なって見える演出 */}
        {queue.length > 1 && <div className="card-shadow" />}
        <div
          key={current.id + queue.length + missed.size}
          className={`card-drag ${hint} ${drag.current ? '' : 'settle'}`}
          style={{ transform: `translateX(${offset}px) rotate(${offset / 22}deg)` }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onCancel}
        >
          <div className={flipped ? 'card flipped' : 'card'}>
            {/* 表: 英語と発音記号 */}
            <div className="face front">
              {/* 長い熟語は文字を小さくして、1語が途中で折り返されないようにする */}
              <p className={current.word.length > 12 ? 'card-word long' : 'card-word'}>{current.word}</p>
              {current.ipa && <p className="card-ipa">/{current.ipa}/</p>}
              <LevelMeter level={levelNow(current)} />
              <p className="card-hint">タップで答えを見る／自信があればそのまま左右にスワイプ</p>
            </div>
            {/* 裏: 意味と例文 */}
            <div className="face back">
              <p className="card-back-word">
                {current.word}
                {current.kana && <span>{current.kana}</span>}
              </p>
              <ul className="card-meanings">
                {current.meanings.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
              {current.example && <p className="card-example">{current.example}</p>}
              {current.exampleJa && <p className="card-example-ja">{current.exampleJa}</p>}
              {similar.length > 0 && (
                <p className="card-similar">似ている単語: {similar.map((s) => s.word.word).join(', ')}</p>
              )}
            </div>
          </div>
          <span className="stamp ok">覚えた</span>
          <span className="stamp ng">もう一度</span>
        </div>
      </div>

      {/* スワイプの代わりに使えるボタン */}
      <div className="study-actions">
        {flipped ? (
          <>
            <button className="btn ng" onClick={() => decide('left')}>
              ← 間違えた
            </button>
            {canSpeak && (
              <button className="icon-btn" aria-label="発音を聞く" onClick={() => speak(current.word)}>
                🔊
              </button>
            )}
            <button className="btn ok" onClick={() => decide('right')}>
              合ってた →
            </button>
          </>
        ) : (
          <>
            {canSpeak && (
              <button className="icon-btn" aria-label="発音を聞く" onClick={() => speak(current.word)}>
                🔊
              </button>
            )}
            <button className="btn primary" onClick={() => setFlipped(true)}>
              答えを見る
            </button>
          </>
        )}
      </div>
    </section>
  );
}

// 結果から開く単語の詳細(読むだけ。編集は単語帳から)
function ResultSheet({ word, onClose }: { word: Word | null; onClose: () => void }) {
  if (!word) return null;
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet result-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="headword-row">
          <h2 className="headword">{word.word}</h2>
          {canSpeak && (
            <button className="icon-btn" aria-label="発音を聞く" onClick={() => speak(word.word)}>
              🔊
            </button>
          )}
        </div>
        <p className="pron">
          {word.ipa && <span>/{word.ipa}/</span>}
          {word.kana && <span>{word.kana}</span>}
        </p>
        <ul className="meanings">
          {word.meanings.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
        {word.example && <p className="example">{word.example}</p>}
        {word.exampleJa && <p className="example-ja">{word.exampleJa}</p>}
        <div className="level-detail">
          <span>理解度 Lv {effectiveLevel(word)} / 7</span>
          <LevelMeter level={effectiveLevel(word)} />
        </div>
        <div className="row end">
          <button className="btn primary" onClick={onClose}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
