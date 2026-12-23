import { useEffect, useState } from 'react';
import { switchAccount, watchOtherAccount, type OtherAccount } from './store';

// この端末に残してある「もう1つのアカウント」。講師と生徒の両方を持つ人だけに切り替えを出すために使う
export function useOtherAccount(): OtherAccount | null {
  const [other, setOther] = useState<OtherAccount | null>(null);
  useEffect(() => watchOtherAccount(setOther), []);
  return other;
}

export const accountLabel = (a: OtherAccount) => `${a.role === 'teacher' ? '講師' : '生徒'} ${a.username}`;

// 画面上部の切り替えボタン(もう1つのアカウントがあるときだけ出す)
export function SwitchLink({ other }: { other: OtherAccount | null }) {
  const [busy, setBusy] = useState(false);
  if (!other) return null;
  return (
    <button
      className="link switch-link"
      disabled={busy}
      title={`${accountLabel(other)} に切り替える`}
      onClick={async () => {
        setBusy(true);
        try {
          await switchAccount();
        } catch (e) {
          alert('切り替えられなかった。もう一度ログインし直してほしい。' + ((e as { code?: string }).code ? ` (${(e as { code?: string }).code})` : ''));
        } finally {
          setBusy(false);
        }
      }}
    >
      ⇄ {other.role === 'teacher' ? '講師' : '生徒'}へ
    </button>
  );
}
