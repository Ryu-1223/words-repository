import { useState } from 'react';
import { authErrorMessage, isValidTeacherPassword, normalizeUsername, teacherLogin, teacherSignUp } from './store';

interface Props {
  onClose: () => void;
  onDone: () => void;
}

// 講師の登録・ログイン。生徒より強い認証(ユーザー名 + 8文字以上のパスワード)にする
export default function TeacherAuthDialog({ onClose, onDone }: Props) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const username = normalizeUsername(name);
  const ready = username !== null && isValidTeacherPassword(pw) && (mode === 'login' || pw === pw2);

  const submit = async () => {
    if (!username || !ready || busy) return;
    setBusy(true);
    setError('');
    try {
      if (mode === 'register') await teacherSignUp(username, pw);
      else await teacherLogin(username, pw);
      onDone();
    } catch (e) {
      const code = (e as { code?: string }).code;
      setError(code === 'auth/email-already-in-use' ? 'そのユーザー名は使われています。' : authErrorMessage(e));
      setBusy(false);
    }
  };

  return (
    <div className="sheet-back" onClick={busy ? undefined : onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <h2 className="title">講師（先生）用</h2>
        <div className="seg">
          <button className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>
            ログイン
          </button>
          <button className={mode === 'register' ? 'on' : ''} onClick={() => setMode('register')}>
            新しく登録
          </button>
        </div>
        {mode === 'register' && (
          <p className="muted small">
            講師アカウントでは、担当する生徒の単語帳を見たり単語を追加したりできる。生徒としての単語帳とは別のアカウントになる。
            ユーザー名に本名は入れないこと。
          </p>
        )}
        <label className="field-label">
          ユーザー名（半角英小文字・数字・_ で3〜20文字。本名は入れない）
          <input className="field" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field-label">
          パスワード（8文字以上）
          <input className="field" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
        </label>
        {mode === 'register' && (
          <label className="field-label">
            確認のためもう一度
            <input className="field" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
          </label>
        )}
        {mode === 'register' && pw2 && pw !== pw2 && <p className="warn-text small">パスワードが一致しない</p>}
        {error && <p className="warn-text">{error}</p>}
        <div className="row end">
          <button className="btn" onClick={onClose} disabled={busy}>
            やめる
          </button>
          <button className="btn primary" onClick={submit} disabled={!ready || busy}>
            {busy ? '処理中…' : mode === 'register' ? '登録する' : 'ログインする'}
          </button>
        </div>
      </div>
    </div>
  );
}
