import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import AccountDialog from './AccountDialog';
import TeacherAuthDialog from './TeacherAuthDialog';
import PushSection from './PushSection';
import { accountLabel } from './AccountSwitch';
import { forgetOtherAccount, joinTeacher, logout, switchAccount, type OtherAccount, profileName, setDisplayName, unlink, usernameOf, watchMyTeachers } from './store';
import type { Profile, TeacherLink, Word } from './types';

interface Props {
  user: User;
  profile: Profile | null;
  words: Word[];
  onClose: () => void;
  onNotice: (text: string) => void;
  other?: OtherAccount | null; // この端末に残してある、もう1つのアカウント
}

// 生徒の「アカウント」シート: 引き継ぎ(ユーザー名)・講師とつなぐ・講師用の入口
export default function AccountSheet({ user, profile, words, onClose, onNotice, other }: Props) {
  const [view, setView] = useState<'menu' | 'username' | 'teacher'>('menu');
  const [teachers, setTeachers] = useState<TeacherLink[]>([]);
  const [code, setCode] = useState('');
  const [name, setName] = useState(profile?.displayName || profile?.username || usernameOf(user) || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => watchMyTeachers(user.uid, setTeachers), [user.uid]);

  if (view === 'username') {
    return (
      <AccountDialog
        words={words}
        onClose={() => setView('menu')}
        onDone={(text) => {
          onNotice(text);
          onClose();
        }}
      />
    );
  }
  if (view === 'teacher') {
    return (
      <TeacherAuthDialog
        onClose={() => setView('menu')}
        onDone={() => {
          onClose();
        }}
      />
    );
  }

  const username = usernameOf(user);

  // 招待コードで講師とつながる。講師に見える名前(偽名でよい)も一緒に保存する
  const join = async () => {
    setError('');
    if (!name.trim()) {
      setError('講師に表示される名前を入れてほしい。');
      return;
    }
    setBusy(true);
    try {
      await setDisplayName(user.uid, name.trim().slice(0, 20));
      const t = await joinTeacher(user.uid, code);
      setCode('');
      onNotice(`${t || '講師'}先生とつながった。先生があなたの単語帳を見たり、単語を追加したりできるようになった。`);
    } catch (e) {
      const msg = (e as Error).message;
      setError(/permission/i.test(msg) ? 'つなげなかった。招待コードが正しいか、期限内か確かめてほしい。' : msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sheet-back" onClick={busy ? undefined : onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <h2 className="title">アカウント</h2>

        {/* もう1つのアカウント(講師と生徒の両方を使う人だけに出る) */}
        {other && (
          <section className="sheet-section">
            <h3 className="label">アカウントの切り替え</h3>
            <div className="row">
              <button
                className="btn grow"
                onClick={() => {
                  onClose();
                  void switchAccount();
                }}
              >
                ⇄ {accountLabel(other)} に切り替える
              </button>
              <button
                className="link small"
                onClick={() => {
                  if (confirm(`${accountLabel(other)} をこの端末から外す？ 単語帳や生徒の情報は消えない。もう一度使うときはログインし直す。`)) void forgetOtherAccount();
                }}
              >
                この端末から外す
              </button>
            </div>
          </section>
        )}

        {/* 引き継ぎ */}
        <section className="sheet-section">
          <h3 className="label">別の端末への引き継ぎ</h3>
          {user.isAnonymous ? (
            <>
              <p className="muted small">今はこのブラウザだけの単語帳。ユーザー名と4桁の数字を登録すると、別の端末でも使える。</p>
              <button className="btn" onClick={() => setView('username')}>
                ユーザー名で引き継ぐ / ログイン
              </button>
            </>
          ) : (
            <div className="row">
              <p className="grow">
                ユーザー名: <b>{username}</b>
              </p>
              <button
                className="btn small"
                onClick={() => {
                  if (
                    confirm(
                      other
                        ? `ログアウトすると、この端末では ${accountLabel(other)} に切り替わる。「ユーザー名でログイン」すれば今の単語帳に戻れる。ログアウトする？`
                        : 'ログアウトすると、このブラウザでは新しい空の単語帳になる。「ユーザー名でログイン」すれば今の単語帳に戻れる。ログアウトする？',
                    )
                  ) {
                    void logout();
                    onClose();
                  }
                }}
              >
                ログアウト
              </button>
            </div>
          )}
        </section>

        {/* 講師とつなぐ */}
        <section className="sheet-section">
          <h3 className="label">講師（先生）</h3>
          {teachers.length > 0 && (
            <ul className="link-list">
              {teachers.map((t) => (
                <li key={t.teacherUid}>
                  <span>{t.teacherName || '講師'} 先生</span>
                  <button
                    className="link danger-text"
                    onClick={() => {
                      if (confirm(`${t.teacherName || '講師'}先生との連携を解除する？ 先生はあなたの単語帳を見られなくなる。`)) void unlink(user.uid, t.teacherUid);
                    }}
                  >
                    解除
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="muted small">先生から受け取った招待コードを入れると、先生があなたの単語帳を見たり単語を追加したりできるようになる。</p>
          <label className="field-label">
            先生に表示される名前（本名は入れない。ニックネームでよい）
            <input className="field" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} placeholder={profileName(profile)} />
          </label>
          <div className="row">
            <input
              className="field code"
              placeholder="招待コード"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              maxLength={8}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
            <button className="btn primary" onClick={join} disabled={busy || code.trim().length < 6}>
              {busy ? '…' : 'つなぐ'}
            </button>
          </div>
          {error && <p className="warn-text small">{error}</p>}
        </section>

        <PushSection uid={user.uid} />

        <section className="sheet-section">
          <button className="link" onClick={() => setView('teacher')}>
            講師（先生）の方はこちら →
          </button>
        </section>

        <div className="row end">
          <button className="btn" onClick={onClose}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
