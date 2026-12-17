import { useMemo, useState } from 'react';
import { deleteWord } from './store';
import { findSimilar } from './similar';
import { canSpeak, speak } from './speech';
import type { Word } from './types';

interface Props {
  words: Word[];
  uid: string | null;
  onEdit: (w: Word) => void;
  onAdd: () => void;
}

export default function WordList({ words, uid, onEdit, onAdd }: Props) {
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  // 新しく登録した順に並べ、英語・日本語のどちらでも絞り込めるようにする
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return words
      .filter((w) => !q || w.word.toLowerCase().includes(q) || w.meanings.some((m) => m.includes(q)))
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [words, query]);

  const open = words.find((w) => w.id === openId) ?? null;
  const similar = useMemo(() => (open ? findSimilar(open, words) : []), [open, words]);

  if (words.length === 0) {
    return (
      <section className="panel empty">
        <p className="empty-lead">まだ単語が登録されていない</p>
        <p className="muted">授業や自習でメモした、知らなかった単語を登録するところから始める。</p>
        <button className="btn primary" onClick={onAdd}>
          単語・表現を追加する
        </button>
      </section>
    );
  }

  return (
    <section className="panel">
      <div className="list-head">
        <h2 className="title">単語帳</h2>
        <span className="muted">{words.length} 語</span>
      </div>
      <input className="field" placeholder="単語・意味で検索" value={query} onChange={(e) => setQuery(e.target.value)} />
      <ul className="word-list">
        {shown.map((w) => (
          <li key={w.id}>
            <button onClick={() => setOpenId(w.id)}>
              <span className="w-word">{w.word}</span>
              <span className="w-mean">{w.meanings.join('、')}</span>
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
              <p className="example">
                {open.example}
                {canSpeak && (
                  <button className="icon-btn small" aria-label="例文を聞く" onClick={() => speak(open.example)}>
                    🔊
                  </button>
                )}
              </p>
            )}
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
            <p className="muted stats">
              学習記録: 正解 {open.correct} 回 / 間違い {open.wrong} 回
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
    </section>
  );
}
