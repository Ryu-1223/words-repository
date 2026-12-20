import { useEffect, useState } from 'react';
import { disablePush, enablePush, isIOS, pushState, type PushState } from './push';

// 「アカウント」シートの復習の通知の設定
export default function PushSection({ uid }: { uid: string }) {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    void pushState().then(setState);
  }, []);
  if (!state || state === 'unavailable') return null; // 未対応のブラウザ・通知の設定が無い環境では出さない

  const toggle = async () => {
    setBusy(true);
    setError('');
    try {
      setState(state === 'on' ? await disablePush(uid) : await enablePush(uid));
    } catch (e) {
      setError('設定できなかった: ' + (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="sheet-section">
      <h3 className="label">復習の通知</h3>
      <p className="muted small">毎日18時ごろ、復習する単語があってまだ今日の目標を達成していなければ、この端末に通知する。</p>
      {state === 'needs-install' ? (
        <p className="small">
          {isIOS ? 'iPhone では、Safari の共有ボタン →「ホーム画面に追加」で追加したアプリから開くと通知を設定できる。' : 'このブラウザでは通知を使えない。'}
        </p>
      ) : state === 'denied' ? (
        <p className="small warn-text">通知がブロックされている。端末やブラウザの設定で、このサイトの通知を許可してから設定し直す。</p>
      ) : (
        <button className={state === 'on' ? 'btn' : 'btn primary'} disabled={busy} onClick={toggle}>
          {busy ? '…' : state === 'on' ? '通知を止める' : '通知を受け取る'}
        </button>
      )}
      {state === 'on' && <p className="ok-text small">この端末で通知を受け取る設定になっている</p>}
      {error && <p className="warn-text small">{error}</p>}
    </section>
  );
}
