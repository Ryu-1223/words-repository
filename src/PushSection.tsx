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
      setState(state === 'on' ? await disablePush() : await enablePush(uid));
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

// ---------- 学習の結果画面に出す「通知をオンにしませんか？」の案内 ----------
// 端末の許可画面はボタンを押した操作の中でしか出せないため、先にアプリ内のカードで聞き、
// 「オンにする」を押したときに初めて許可を求める。
const PROMPT_UNTIL_KEY = 'tangocho-push-prompt-until'; // この時刻(ms)までは案内を出さない
const SNOOZE_DAYS = 3;
const snooze = () => localStorage.setItem(PROMPT_UNTIL_KEY, String(Date.now() + SNOOZE_DAYS * 86400_000));
const snoozed = () => Date.now() < Number(localStorage.getItem(PROMPT_UNTIL_KEY) ?? 0);

// 案内の文言(出すたびにランダムに選ぶ)
const PROMPT_LINES = [
  '復習のタイミング、通知で教えようか？',
  '単語たち、また会いたがってるよ。忘れる前に呼びに行こうか？',
  'やる単語がたまったら、ピコンってお知らせするね。',
  '通知、オンにしとく？ やる単語がある日だけ、1日1回だけ送るよ。',
];

export function PushPrompt({ uid }: { uid: string }) {
  const [state, setState] = useState<PushState | null>(null);
  const [line] = useState(() => PROMPT_LINES[Math.floor(Math.random() * PROMPT_LINES.length)]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'on' | 'later' | 'error' | null>(null);
  useEffect(() => {
    if (!snoozed()) void pushState().then(setState);
  }, []);

  if (result === 'error')
    return <p className="warn-text small push-prompt-done">通知を設定できなかった。「アカウント」の画面から設定し直せる。</p>;
  if (result === 'on') return <p className="ok-text small push-prompt-done">通知をオンにした。やる単語がある日にお知らせする。</p>;
  // 出すのは「まだオンにしていない」か「ホーム画面に追加すれば使える(iPhone)」ときだけ。
  // ブラウザで拒否済み・未対応・オン済み・「あとで」から3日以内は出さない
  if (result === 'later' || (state !== 'off' && state !== 'needs-install')) return null;
  if (state === 'needs-install' && !isIOS) return null;

  const later = () => {
    snooze();
    setResult('later');
  };
  const turnOn = async () => {
    setBusy(true);
    try {
      const next = await enablePush(uid);
      if (next === 'on') setResult('on');
      else later(); // 許可画面で拒否・閉じた場合(拒否ならこの先もブラウザ側で出なくなる)
    } catch {
      snooze();
      setResult('error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="push-prompt">
      <p className="push-prompt-line">🔔 {line}</p>
      {state === 'needs-install' ? (
        <>
          <p className="muted small">
            iPhone では、ホーム画面に追加したアプリから開くと通知を使える。Safari の共有ボタン（□に↑）→「ホーム画面に追加」で追加して、ホーム画面のアイコンから開いてほしい。
          </p>
          <div className="row end">
            <button className="btn" onClick={later}>
              あとで
            </button>
          </div>
        </>
      ) : (
        <div className="row end">
          <button className="btn" onClick={later} disabled={busy}>
            あとで
          </button>
          <button className="btn primary" onClick={() => void turnOn()} disabled={busy}>
            {busy ? '…' : 'オンにする'}
          </button>
        </div>
      )}
    </div>
  );
}
