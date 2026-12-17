import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { checkRedirectResult, firebaseEnabled, login, loginErrorMessage, logout, watchUser, watchWords } from './store';
import type { Word } from './types';
import AddWord from './AddWord';
import WordList from './WordList';
import Study from './Study';

type Tab = 'list' | 'add' | 'study';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!firebaseEnabled);
  const [words, setWords] = useState<Word[]>([]);
  const [tab, setTab] = useState<Tab>('list');
  const [editing, setEditing] = useState<Word | null>(null); // 編集中の単語(追加タブを編集モードで開く)
  const [loginError, setLoginError] = useState('');

  // リダイレクト方式のログインから戻ったとき、失敗していれば理由を表示する
  useEffect(() => {
    checkRedirectResult().catch((e) => setLoginError(loginErrorMessage(e)));
  }, []);

  // ログイン状態の監視
  useEffect(
    () =>
      watchUser((u) => {
        setUser(u);
        setAuthReady(true);
      }),
    [],
  );

  const uid = user?.uid ?? null;
  // Firebase 利用時はログイン後に、ローカルモードでは即座に単語一覧を購読する
  const canUse = !firebaseEnabled || uid !== null;
  useEffect(() => {
    if (!canUse) {
      setWords([]);
      return;
    }
    return watchWords(uid, setWords);
  }, [uid, canUse]);

  if (!authReady) return <div className="center-screen muted">読み込み中…</div>;

  if (!canUse) {
    return (
      <div className="center-screen">
        <h1 className="brand">マイ単語帳</h1>
        <p className="muted">知らなかった単語を集めて、自分だけの単語帳を作る</p>
        <button
          className="btn primary"
          onClick={() => {
            setLoginError('');
            login().catch((e) => setLoginError(loginErrorMessage(e)));
          }}
        >
          Google でログイン
        </button>
        {loginError && <p className="warn-text">{loginError}</p>}
      </div>
    );
  }

  const openEdit = (w: Word) => {
    setEditing(w);
    setTab('add');
  };
  const go = (t: Tab) => {
    setEditing(null);
    setTab(t);
  };

  return (
    <div className="app">
      <header className="topbar">
        <h1 className="brand small">マイ単語帳</h1>
        {firebaseEnabled ? (
          <button className="link" onClick={() => logout()}>
            ログアウト
          </button>
        ) : (
          <span className="badge" title="Firebase 未設定のため、この端末のブラウザ内にだけ保存される">
            この端末に保存
          </span>
        )}
      </header>

      <main className="content">
        {tab === 'list' && <WordList words={words} uid={uid} onEdit={openEdit} onAdd={() => go('add')} />}
        {tab === 'add' && (
          <AddWord
            key={editing?.id ?? 'new'}
            words={words}
            uid={uid}
            editing={editing}
            onEdit={openEdit}
            onDone={() => setEditing(null)}
          />
        )}
        {tab === 'study' && <Study words={words} uid={uid} onAdd={() => go('add')} />}
      </main>

      <nav className="tabbar">
        <button className={tab === 'list' ? 'tab active' : 'tab'} onClick={() => go('list')}>
          <span className="tab-icon">📖</span>単語帳
        </button>
        <button className={tab === 'add' ? 'tab add active' : 'tab add'} onClick={() => go('add')}>
          <span className="tab-icon">＋</span>追加
        </button>
        <button className={tab === 'study' ? 'tab active' : 'tab'} onClick={() => go('study')}>
          <span className="tab-icon">🃏</span>学習
        </button>
      </nav>
    </div>
  );
}
