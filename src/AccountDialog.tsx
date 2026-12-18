import { useState } from 'react';
import { authErrorMessage, isValidPin, loginWithUsername, normalizeUsername, registerUsername } from './store';
import type { Word } from './types';

interface Props {
  words: Word[]; // 今の(匿名の)単語帳。ログイン時に統合する
  onClose: () => void;
  onDone: (message: string) => void;
}

type Mode = 'register' | 'login';

// 「ユーザー名で引き継ぐ」ダイアログ。新規登録と、別の端末で作ったユーザー名でのログインを切り替えられる
export default function AccountDialog({ words, onClose, onDone }: Props) {
  const [mode, setMode] = useState<Mode>('register');
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState(''); // 登録時の確認用
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const username = normalizeUsername(name);
  const ready = username !== null && isValidPin(pin) && (mode === 'login' || pin === pin2);

  const switchMode = (m: Mode) => {
    setMode(m);
    setError('');
    setPin('');
    setPin2('');
  };

  const submit = async () => {
    if (!username || !ready || busy) return;
    setError('');
    if (mode === 'login' && words.length > 0) {
      const ok = confirm(
        `「${username}」の単語帳にログインし、このブラウザの単語 ${words.length} 語をそちらに統合する？\n（同じ単語は意味を足し合わせる。キャンセルするとログインしない）`,
      );
      if (!ok) return;
    }
    setBusy(true);
    try {
      if (mode === 'register') {
        await registerUsername(username, pin);
        onDone(`ユーザー名「${username}」を登録した。別の端末では「ユーザー名でログイン」からこのユーザー名と4桁の数字を入力すれば、同じ単語帳を使える。`);
      } else {
        const merged = await loginWithUsername(username, pin, words);
        onDone(`「${username}」の単語帳にログインした。` + (merged > 0 ? `このブラウザの単語 ${merged} 語を統合した。` : ''));
      }
    } catch (e) {
      setError(authErrorMessage(e));
      setBusy(false);
    }
  };

  // 4桁の数字だけを受け付ける入力欄
  const pinInput = (value: string, set: (v: string) => void, label: string) => (
    <label className="field-label">
      {label}
      <input
        className="field pin"
        type="password"
        inputMode="numeric"
        autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
        maxLength={4}
        placeholder="••••"
        value={value}
        onChange={(e) => set(e.target.value.replace(/\D/g, '').slice(0, 4))}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
      />
    </label>
  );

  return (
    <div className="sheet-back" onClick={busy ? undefined : onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="seg">
          <button className={mode === 'register' ? 'on' : ''} onClick={() => switchMode('register')}>
            新しく登録
          </button>
          <button className={mode === 'login' ? 'on' : ''} onClick={() => switchMode('login')}>
            ユーザー名でログイン
          </button>
        </div>
        <p className="muted">
          {mode === 'register'
            ? '今の単語帳にユーザー名と4桁の数字を付ける。別の端末やブラウザでも同じ単語帳を使えるようになる。'
            : '別の端末で登録したユーザー名と4桁の数字を入力する。'}
        </p>

        <label className="field-label">
          ユーザー名（半角英小文字・数字・_ で3〜20文字）
          <input
            className="field"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="username"
            maxLength={20}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {name.trim() !== '' && !username && <p className="warn-text small">使えるのは半角英小文字・数字・_ で3〜20文字</p>}
        {pinInput(pin, setPin, '4桁の数字')}
        {mode === 'register' && pinInput(pin2, setPin2, '確認のためもう一度')}
        {mode === 'register' && pin2.length === 4 && pin !== pin2 && <p className="warn-text small">数字が一致しない</p>}

        {error && <p className="warn-text">{error}</p>}
        <div className="row end">
          <button className="btn" onClick={onClose} disabled={busy}>
            やめる
          </button>
          <button className="btn primary" onClick={submit} disabled={!ready || busy}>
            {busy ? '処理中…' : mode === 'register' ? '登録する' : 'ログインする'}
          </button>
        </div>
        <p className="muted small">ユーザー名と数字は忘れないようにメモしておくこと。</p>
      </div>
    </div>
  );
}
