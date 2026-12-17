import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  authErrorMessage,
  checkRedirectResult,
  firebaseEnabled,
  linkGoogle,
  logout,
  retryAnonymous,
  switchToGoogle,
  watchUser,
  watchWords,
  type LinkResult,
} from './store';
import type { Word } from './types';
import AddWord from './AddWord';
import WordList from './WordList';
import Study from './Study';

type Tab = 'list' | 'add' | 'study';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!firebaseEnabled);
  const [authError, setAuthError] = useState(''); // 匿名ログイン自体に失敗したとき
  const [words, setWords] = useState<Word[]>([]);
  const [tab, setTab] = useState<Tab>('list');
  const [editing, setEditing] = useState<Word | null>(null); // 編集中の単語(追加タブを編集モードで開く)
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null); // 連携の結果などのお知らせ
  const [busy, setBusy] = useState(false); // 連携処理中
  const [, setTick] = useState(0); // 連携後に isAnonymous の表示を更新するため

  // ログイン状態の監視(未ログインなら自動で匿名ログインされる)
  useEffect(
    () =>
      watchUser(
        (u) => {
          setUser(u);
          setAuthError('');
          setAuthReady(true);
        },
        (e) => {
          setAuthError(authErrorMessage(e));
          setAuthReady(true);
        },
      ),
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

  // 連携の結果を処理する。既に使われている Google アカウントなら、切り替えて単語を統合するか確認する
  const handleLink = async (r: LinkResult | null) => {
    if (!r || r.kind === 'redirect') return;
    if (r.kind === 'linked') {
      setTick((t) => t + 1);
      setNotice({ text: 'Google と連携した。他の端末でも同じ Google アカウントで連携すれば、この単語帳を使える。' });
      return;
    }
    const who = r.email || 'この Google アカウント';
    const ok =
      words.length === 0 ||
      confirm(
        `${who} には既に別の単語帳がある。\nそのアカウントに切り替え、このブラウザの単語 ${words.length} 語をそちらに統合する？\n（キャンセルすると今のまま）`,
      );
    if (!ok) {
      setNotice({ text: `${who} には既に別の単語帳があるため、連携をやめた。` });
      return;
    }
    const merged = await switchToGoogle(r.credential, words);
    setNotice({
      text:
        `${who} の単語帳に切り替えた。` + (merged > 0 ? `このブラウザの単語 ${merged} 語を統合した。` : ''),
    });
  };

  // リダイレクト方式で連携して戻ってきたときの結果
  useEffect(() => {
    if (!uid) return;
    checkRedirectResult()
      .then(handleLink)
      .catch((e) => setNotice({ text: authErrorMessage(e), error: true }));
    // 初回の uid 確定時に1度だけ確認する
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid !== null]);

  const startLink = async () => {
    setNotice(null);
    setBusy(true);
    try {
      await handleLink(await linkGoogle());
    } catch (e) {
      setNotice({ text: authErrorMessage(e), error: true });
    } finally {
      setBusy(false);
    }
  };

  const doLogout = () => {
    if (confirm('ログアウトすると、このブラウザでは新しい空の単語帳になる。もう一度「Google と連携」すれば今の単語帳に戻れる。ログアウトする？')) {
      void logout();
      setNotice(null);
    }
  };

  if (!authReady) return <div className="center-screen muted">読み込み中…</div>;

  // 匿名ログインに失敗した(初回起動時にオフラインだった等)
  if (!canUse) {
    return (
      <div className="center-screen">
        <h1 className="brand">マイ単語帳</h1>
        <p className="warn-text">{authError || '準備できなかった。'}</p>
        <button
          className="btn primary"
          onClick={() => retryAnonymous().catch((e) => setAuthError(authErrorMessage(e)))}
        >
          もう一度試す
        </button>
      </div>
    );
  }

  const anonymous = firebaseEnabled && (user?.isAnonymous ?? true);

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
        {!firebaseEnabled ? (
          <span className="badge" title="Firebase 未設定のため、この端末のブラウザ内にだけ保存される">
            この端末に保存
          </span>
        ) : anonymous ? (
          <button className="btn small" onClick={startLink} disabled={busy}>
            {busy ? '連携中…' : 'Google と連携'}
          </button>
        ) : (
          <span className="account">
            <span className="muted">{user?.email}</span>
            <button className="link" onClick={doLogout}>
              ログアウト
            </button>
          </span>
        )}
      </header>

      {notice && (
        <div className={notice.error ? 'notice error' : 'notice'}>
          <p>{notice.text}</p>
          <button className="link" aria-label="閉じる" onClick={() => setNotice(null)}>
            ✕
          </button>
        </div>
      )}
      {anonymous && tab === 'list' && !notice && (
        <p className="anon-note">
          単語帳は今このブラウザに結び付いている。ブラウザのデータを消したり機種変更したりしても残るように、「Google と連携」しておくと安全。
        </p>
      )}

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
