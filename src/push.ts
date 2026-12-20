// 復習の通知(Web Push)。Firebase Cloud Messaging の端末トークンを取得して Firestore に保存する。
// 通知の表示は PWA の Service Worker に読み込む public/push-sw.js が行う。
import { deleteToken, getMessaging, getToken, isSupported } from 'firebase/messaging';
import { deletePushToken, firebaseApp, savePushToken } from './store';

const VAPID_KEY = import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined;
const LOCAL_KEY = 'tangocho-push-token'; // この端末で通知を受け取る設定にしたときのトークン

// iPhone では、ホーム画面に追加したアプリとして開いているときだけ通知を使える
export const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

export type PushState = 'unavailable' | 'needs-install' | 'off' | 'on' | 'denied';

// この端末での通知の状態
export async function pushState(): Promise<PushState> {
  if (!firebaseApp || !VAPID_KEY || !('serviceWorker' in navigator) || !('Notification' in window)) {
    return isIOS && !isStandalone() ? 'needs-install' : 'unavailable';
  }
  if (!(await isSupported())) return isIOS && !isStandalone() ? 'needs-install' : 'unavailable';
  if (Notification.permission === 'denied') return 'denied';
  return localStorage.getItem(LOCAL_KEY) && Notification.permission === 'granted' ? 'on' : 'off';
}

// 通知を受け取る: 許可を求め、端末トークンを保存する(ボタンを押した操作の中で呼ぶ)
export async function enablePush(uid: string): Promise<PushState> {
  if (!firebaseApp || !VAPID_KEY) return 'unavailable';
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'off';
  const registration = await navigator.serviceWorker.ready;
  const token = await getToken(getMessaging(firebaseApp), { vapidKey: VAPID_KEY, serviceWorkerRegistration: registration });
  await savePushToken(uid, token);
  localStorage.setItem(LOCAL_KEY, token);
  return 'on';
}

// 通知をやめる: トークンを無効にして削除する
export async function disablePush(uid: string): Promise<PushState> {
  const token = localStorage.getItem(LOCAL_KEY);
  localStorage.removeItem(LOCAL_KEY);
  if (token) {
    await deletePushToken(uid, token).catch(() => {});
    if (firebaseApp) await deleteToken(getMessaging(firebaseApp)).catch(() => {});
  }
  return 'off';
}
