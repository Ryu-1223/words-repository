import { useEffect, useState } from 'react';
import { StageSummary } from './LevelMeter';
import { daysAgo, StudentStats } from './GoalCard';
import { goalView } from './goal';
import { isReview, lastStudied } from './srs';
import type { User } from 'firebase/auth';
import AddWord from './AddWord';
import ImportLegacy from './ImportLegacy';
import Help from './Help';
import { accountLabel, SwitchLink, useOtherAccount } from './AccountSwitch';
import WordList from './WordList';
import {
  createInvite,
  deleteInvite,
  logout,
  resetStudentPin,
  profileName,
  unlink,
  watchInvites,
  watchProfileOf,
  watchStudents,
  watchWords,
} from './store';
import type { Invite, Profile, StudentLink, Word } from './types';

interface Props {
  user: User;
  profile: Profile;
}

// 講師の画面: 担当生徒の一覧・招待コード・生徒ごとの単語帳
export default function TeacherApp({ user, profile }: Props) {
  const [students, setStudents] = useState<StudentLink[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false); // 使い方
  const other = useOtherAccount(); // 自分の学習用の生徒アカウント(この端末に残してあるとき)

  useEffect(() => watchStudents(user.uid, setStudents), [user.uid]);

  return (
    <div className="app">
      <header className="topbar">
        <h1 className="brand small">
          マイ単語帳 <span className="badge teacher">講師</span>
        </h1>
        <span className="account">
          <SwitchLink other={other} />
          <button className="link help-link" onClick={() => setHelpOpen(true)}>
            使い方
          </button>
          <span className="muted">{profile.username}</span>
          <button
            className="link"
            onClick={() => {
              if (confirm(other ? `ログアウトする？ この端末では ${accountLabel(other)} に切り替わる。` : 'ログアウトする？')) void logout();
            }}
          >
            ログアウト
          </button>
        </span>
      </header>
      {helpOpen && <Help role="teacher" onClose={() => setHelpOpen(false)} />}
      {selected ? (
        <StudentView teacherUid={user.uid} studentUid={selected} onBack={() => setSelected(null)} />
      ) : (
        <main className="content">
          <Home user={user} profile={profile} students={students} onOpen={setSelected} />
        </main>
      )}
    </div>
  );
}

// ---------- 担当生徒の一覧 + 招待コード ----------
function Home({ user, profile, students, onOpen }: { user: User; profile: Profile; students: StudentLink[]; onOpen: (uid: string) => void }) {
  const [invites, setInvites] = useState<Invite[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => watchInvites(user.uid, setInvites), [user.uid]);
  const active = invites.filter((i) => i.expiresAt > Date.now());

  return (
    <section className="panel">
      <div className="list-head">
        <h2 className="title">担当生徒</h2>
        <span className="muted">{students.length} 人</span>
      </div>
      {students.length === 0 && <p className="muted">まだ担当生徒がいない。下の招待コードを発行して生徒に伝え、生徒のアプリの「アカウント」→「講師（先生）」で入力してもらう。</p>}
      <ul className="word-list">
        {students.map((s) => (
          <StudentRow key={s.studentUid} uid={s.studentUid} onOpen={() => onOpen(s.studentUid)} />
        ))}
      </ul>

      <h2 className="title section-gap">招待コード</h2>
      <p className="muted small">発行から7日間有効。期限内なら複数の生徒が同じコードを使える。</p>
      {active.map((i) => (
        <div key={i.code} className="invite">
          <span className="invite-code">{i.code}</span>
          <span className="muted small">{new Date(i.expiresAt).toLocaleDateString('ja-JP')} まで</span>
          <button className="link danger-text" onClick={() => void deleteInvite(i.code)}>
            無効にする
          </button>
        </div>
      ))}
      <button
        className="btn primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            await createInvite(user.uid, profile.username ?? '');
          } catch (e) {
            setError('発行できなかった。' + ((e as { code?: string }).code === 'permission-denied' ? 'Firebase のセキュリティルールが古い可能性がある。' : ''));
          } finally {
            setBusy(false);
          }
        }}
      >
        招待コードを発行する
      </button>
      {error && <p className="warn-text small">{error}</p>}
    </section>
  );
}

// 生徒1人分の行: 名前と単語数(講師が追加した数)
function StudentRow({ uid, onOpen }: { uid: string; onOpen: () => void }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [words, setWords] = useState<Word[]>([]);
  useEffect(() => {
    const a = watchProfileOf(uid, setProfile);
    const b = watchWords(uid, setWords);
    return () => {
      a();
      b();
    };
  }, [uid]);
  const byTeacher = words.filter((w) => w.addedBy === 'teacher').length;
  return (
    <li>
      <button onClick={onOpen}>
        <span className="w-word">{profileName(profile)}</span>
        <span className="w-mean">
          {words.length} 語（講師が追加 {byTeacher} 語）
        </span>
        <span className="row-meta">
          最終学習 {daysAgo(lastStudied(words))} ・ 復習待ち {words.filter((w) => isReview(w)).length} 語 ・ {goalView(profile?.goal).streak} 日連続
          {goalView(profile?.goal).doneToday && ' ・ 今日達成 ✓'}
        </span>
        {words.length > 0 && <StageSummary words={words} />}
      </button>
    </li>
  );
}

// ---------- 生徒1人の単語帳 ----------
function StudentView({ teacherUid, studentUid, onBack }: { teacherUid: string; studentUid: string; onBack: () => void }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [words, setWords] = useState<Word[]>([]);
  const [tab, setTab] = useState<'list' | 'add'>('list');
  const [editing, setEditing] = useState<Word | null>(null);
  const [importing, setImporting] = useState(false); // 旧単語帳の取り込みシート
  const [resetting, setResetting] = useState(false); // PIN の再設定シート
  useEffect(() => {
    const a = watchProfileOf(studentUid, setProfile);
    const b = watchWords(studentUid, setWords);
    return () => {
      a();
      b();
    };
  }, [studentUid]);
  const name = profileName(profile);

  const openEdit = (w: Word) => {
    setEditing(w);
    setTab('add');
  };

  return (
    <>
      <div className="student-head">
        <button className="link" onClick={onBack}>
          ← 生徒一覧
        </button>
        <h2 className="title">{name} さんの単語帳</h2>
        <button
          className="link danger-text small"
          onClick={() => {
            if (confirm(`${name}さんの担当を外す？ ${name}さんの単語帳は見られなくなる（単語は消えない）。`)) {
              void unlink(studentUid, teacherUid);
              onBack();
            }
          }}
        >
          担当を外す
        </button>
        <button className="link small" onClick={() => setImporting(true)}>
          旧単語帳から取り込む
        </button>
        {profile?.username && (
          <button className="link small" onClick={() => setResetting(true)}>
            PIN を作り直す
          </button>
        )}
      </div>
      {resetting && <ResetPin studentUid={studentUid} studentName={name} onClose={() => setResetting(false)} />}
      {importing && <ImportLegacy studentUid={studentUid} studentName={name} words={words} onClose={() => setImporting(false)} />}
      <main className="content">
        {tab === 'list' && <StudentStats words={words} goal={profile?.goal} />}
        {tab === 'list' ? (
          <WordList words={words} uid={studentUid} viewer="teacher" onEdit={openEdit} onAdd={() => setTab('add')} />
        ) : (
          <AddWord
            key={editing?.id ?? 'new'}
            words={words}
            uid={studentUid}
            addedBy="teacher"
            editing={editing}
            onEdit={openEdit}
            onDone={() => setEditing(null)}
          />
        )}
      </main>
      <nav className="tabbar">
        <button
          className={tab === 'list' ? 'tab active' : 'tab'}
          onClick={() => {
            setEditing(null);
            setTab('list');
          }}
        >
          <span className="tab-icon">📖</span>単語帳
        </button>
        <button
          className={tab === 'add' ? 'tab add active' : 'tab add'}
          onClick={() => {
            setEditing(null);
            setTab('add');
          }}
        >
          <span className="tab-icon">＋</span>単語を追加
        </button>
      </nav>
    </>
  );
}

// 生徒の PIN を作り直すシート。新しい PIN はこの画面に一度だけ表示し、どこにも保存しない
function ResetPin({ studentUid, studentName, onClose }: { studentUid: string; studentName: string; onClose: () => void }) {
  const [state, setState] = useState<'confirm' | 'busy' | { username: string; pin: string } | { error: string }>('confirm');
  const run = async () => {
    setState('busy');
    try {
      setState(await resetStudentPin(studentUid));
    } catch (e) {
      setState({ error: e instanceof Error ? e.message : String(e) });
    }
  };
  const done = typeof state === 'object' && 'pin' in state;
  return (
    <div className="sheet-back" onClick={done ? undefined : onClose}>
      <div className="sheet reset-pin" onClick={(e) => e.stopPropagation()}>
        <h2 className="title">{studentName} さんの PIN を作り直す</h2>
        {(state === 'confirm' || state === 'busy') && (
          <>
            <p>
              新しい 4 桁の PIN を自動で作る。今までの PIN は使えなくなり、{studentName}
              さんがログイン中の端末もログアウトされることがある（単語と学習記録は消えない）。
            </p>
            <div className="row end">
              <button className="btn" onClick={onClose} disabled={state === 'busy'}>
                やめる
              </button>
              <button className="btn primary" onClick={() => void run()} disabled={state === 'busy'}>
                {state === 'busy' ? '作り直し中…' : '作り直す'}
              </button>
            </div>
          </>
        )}
        {typeof state === 'object' && 'error' in state && (
          <>
            <p className="warn-text">{state.error}</p>
            <div className="row end">
              <button className="btn" onClick={onClose}>
                閉じる
              </button>
            </div>
          </>
        )}
        {done && (
          <>
            <p className="muted small">この画面を閉じると再表示できない。{studentName} さんに直接伝えてほしい（チャットやメールに残さない）。</p>
            <dl className="pin-result">
              <dt>ユーザー名</dt>
              <dd>{state.username}</dd>
              <dt>新しい PIN</dt>
              <dd className="pin-digits">{state.pin}</dd>
            </dl>
            <div className="row end">
              <button className="btn primary" onClick={onClose}>
                伝えたので閉じる
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
