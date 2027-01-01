import { useState } from 'react';
import Help from './Help';
import { hasUnseenUpdate } from './updates';

// ヘッダーの「使い方」。まだ見ていないアップデートのお知らせがあるときだけ小さな印を付け、
// 押すとお知らせから開く。show = false のとき(単語が0の使い始めの生徒)は印を出さない
export default function HelpLink({ role, show = true }: { role: 'student' | 'teacher'; show?: boolean }) {
  const [open, setOpen] = useState<null | 'help' | 'updates'>(null);
  const [unseen, setUnseen] = useState(hasUnseenUpdate);
  const dot = show && unseen;
  return (
    <>
      <button className="link help-link" onClick={() => setOpen(dot ? 'updates' : 'help')} aria-label={dot ? '使い方（新しいお知らせあり）' : '使い方'}>
        使い方{dot && <span className="new-dot" aria-hidden />}
      </button>
      {open && (
        <Help
          role={role}
          start={open === 'updates' ? 'updates' : undefined}
          onClose={() => {
            setOpen(null);
            setUnseen(hasUnseenUpdate());
          }}
        />
      )}
    </>
  );
}
