import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { authErrorMessage, firebaseEnabled, isTeacherUser, retryAnonymous, usernameOf, watchProfile, watchUser, watchWords } from './store';
import AccountSheet from './AccountSheet';
import TeacherApp from './TeacherApp';
import type { Profile, Word } from './types';
import AddWord from './AddWord';
import WordList from './WordList';
import Study from './Study';
import { isReview } from './srs';
import Help from './Help';
import { SwitchLink, useOtherAccount } from './AccountSwitch';

type Tab = 'list' | 'add' | 'study';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!firebaseEnabled);
  const [authError, setAuthError] = useState(''); // 匿名ログイン自体に失敗したとき
  const [words, setWords] = useState<Word[]>([]);
  // 通知から開いたとき(?tab=study)は学習タブから始める
  const [tab, setTab] = useState<Tab>(() => (new URLSearchParams(location.search).get('tab') === 'study' ? 'study' : 'list'));
  const [editing, setEditing] = useState<Word | null>(null); // 編集中の単語(追加タブを編集モードで開く)
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null); // 連携の結果などのお知らせ
  const [accountOpen, setAccountOpen] = useState(false); // 「アカウント」シート
  const [helpOpen, setHelpOpen] = useState(false); // 使い方
  const [profile, setProfile] = useState<Profile | null>(null); // 役割(講師・生徒)と表示名
  const other = useOtherAccount(); // 講師と生徒の両方のアカウントを使っている人の、もう1つのアカウント
  const [, setTick] = useState(0); // 登録後に isAnonymous の表示を更新するため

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

  // プロフィール(役割)の購読。講師なら講師用の画面に切り替える
  useEffect(() => {
    setProfile(null);
    if (!user || !firebaseEnabled) return;
    return watchProfile(user, setProfile);
  }, [user]);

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

  // 講師アカウントなら講師の画面
  const reviewCount = words.filter((w) => isReview(w)).length;
  if (user && profile?.role === 'teacher') return <TeacherApp user={user} profile={profile} />;
  if (isTeacherUser(user) && !profile) return <div className="center-screen muted">読み込み中…</div>;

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
        <span className="account">
        <SwitchLink other={other} />
        <button className="link help-link" onClick={() => setHelpOpen(true)}>
          使い方
        </button>
        {!firebaseEnabled ? (
          <span className="badge" title="Firebase 未設定のため、この端末のブラウザ内にだけ保存される">
            この端末に保存
          </span>
        ) : (
          <button className="btn small" onClick={() => setAccountOpen(true)}>
            {anonymous ? 'アカウント' : `👤 ${usernameOf(user) ?? 'アカウント'}`}
          </button>
        )}
        </span>
      </header>
      {helpOpen && <Help role="student" onClose={() => setHelpOpen(false)} />}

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
          単語帳は今このブラウザに結び付いている。ブラウザのデータを消したり機種変更したりしても残るように、「アカウント」からユーザー名を登録しておくと安全。
        </p>
      )}

      {accountOpen && user && (
        <AccountSheet
          user={user}
          profile={profile}
          words={words}
          other={other}
          onClose={() => {
            setAccountOpen(false);
            setTick((t) => t + 1);
          }}
          onNotice={(text) => setNotice({ text })}
        />
      )}

      <main className="content">
        {tab === 'list' && <WordList words={words} uid={uid} goal={profile?.goal} showGoal onEdit={openEdit} onAdd={() => go('add')} />}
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
        {tab === 'study' && <Study words={words} uid={uid} goal={profile?.goal} onAdd={() => go('add')} />}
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
          {/* 今日の復習(学習済みで期限が来た単語)の件数 */}
          {reviewCount > 0 && <span className="tab-badge">{reviewCount > 99 ? '99+' : reviewCount}</span>}
        </button>
      </nav>
    </div>
  );
}
