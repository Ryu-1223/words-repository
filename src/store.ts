// データ保存層。Firebase の設定があれば Firestore、無ければ localStorage を使う
import { initializeApp } from 'firebase/app';
import {
  EmailAuthProvider,
  getAuth,
  linkWithCredential,
  onAuthStateChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  initializeFirestore,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  setDoc,
} from 'firebase/firestore';
import type { Word } from './types';

const env = import.meta.env;
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: env.VITE_FIREBASE_APP_ID as string | undefined,
};

// 環境変数が設定されているときだけ Firebase を使う
export const firebaseEnabled = Boolean(config.apiKey && config.projectId);

const app = firebaseEnabled ? initializeApp(config) : null;
const auth = app ? getAuth(app) : null;
// オフラインでも読み書きでき、復帰時に自動で同期されるようにローカルキャッシュを有効化
const db = app
  ? initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      ignoreUndefinedProperties: true, // 例文が無い単語などで undefined の項目を保存しない
    })
  : null;

// ---------- 認証 ----------
// 初回は匿名ログインし、任意で「ユーザー名 + 4桁の数字」に登録して別の端末へ引き継げるようにする

// ログイン状態を監視し、未ログインなら自動で匿名ログインする
export function watchUser(cb: (user: User | null) => void, onError: (e: unknown) => void): () => void {
  if (!auth) {
    cb(null);
    return () => {};
  }
  const a = auth;
  return onAuthStateChanged(a, (u) => {
    if (u) cb(u);
    else signInAnonymously(a).catch(onError); // 成功すると再びこのコールバックが呼ばれる
  });
}

// 匿名ログインを手動でやり直す(初回起動時に通信できなかった場合など)
export async function retryAnonymous(): Promise<void> {
  if (auth && !auth.currentUser) await signInAnonymously(auth);
}

// ユーザー名は Firebase のメールアドレス、4桁の数字はパスワードに変換して使う
const EMAIL_DOMAIN = 'tangocho.local';
const PIN_PREFIX = 'tango-'; // Firebase のパスワードは6文字以上必要なため固定の接頭辞を付ける

// ユーザー名を正規化する(小文字化し前後の空白を除く)。使えない形なら null
export function normalizeUsername(raw: string): string | null {
  const u = raw.trim().toLowerCase();
  return /^[a-z0-9_]{3,20}$/.test(u) ? u : null;
}
export const isValidPin = (pin: string) => /^\d{4}$/.test(pin);

const toEmail = (username: string) => `${username}@${EMAIL_DOMAIN}`;
const toPassword = (pin: string) => PIN_PREFIX + pin;

// ログイン中のユーザー名(匿名なら null)
export function usernameOf(user: User | null): string | null {
  const email = user?.email;
  return email?.endsWith('@' + EMAIL_DOMAIN) ? email.slice(0, -EMAIL_DOMAIN.length - 1) : null;
}

// 今の匿名アカウントにユーザー名とパスワードを登録する(データはそのまま引き継がれる)
export async function registerUsername(username: string, pin: string): Promise<void> {
  const user = auth?.currentUser;
  if (!user) throw new Error('not signed in');
  await linkWithCredential(user, EmailAuthProvider.credential(toEmail(username), toPassword(pin)));
  await user.reload(); // isAnonymous / email の表示を更新する
}

// 別のアカウントにユーザー名でログインし、今の匿名アカウントの単語を統合する
// (ログインすると匿名アカウントのデータは読めなくなるため、先に手元の一覧を渡してもらう)
export async function loginWithUsername(username: string, pin: string, carry: Word[]): Promise<number> {
  if (!auth || !db) return 0;
  const { user } = await signInWithEmailAndPassword(auth, toEmail(username), toPassword(pin));
  if (carry.length === 0) return 0;
  const col = collection(db, 'users', user.uid, 'words');
  const existing = new Map((await getDocs(col)).docs.map((d) => [d.id, d.data() as Word]));
  let merged = 0;
  for (const w of carry) {
    const cur = existing.get(w.id);
    // 同じ単語が既にあれば意味だけ足し合わせ、無ければそのまま追加する
    const next: Word = cur ? { ...cur, meanings: [...new Set([...cur.meanings, ...w.meanings])] } : w;
    if (cur && next.meanings.length === cur.meanings.length) continue;
    await setDoc(doc(col, w.id), next);
    merged++;
  }
  return merged;
}

// Firebase のエラーコードを利用者向けの説明に変換する
export function authErrorMessage(e: unknown): string {
  const code = (e as { code?: string }).code ?? 'unknown';
  const map: Record<string, string> = {
    'auth/email-already-in-use': 'そのユーザー名は使われています。別のユーザー名にしてほしい。',
    'auth/credential-already-in-use': 'そのユーザー名は使われています。別のユーザー名にしてほしい。',
    'auth/invalid-credential': 'ユーザー名かパスワードが違う。',
    'auth/wrong-password': 'ユーザー名かパスワードが違う。',
    'auth/user-not-found': 'ユーザー名かパスワードが違う。',
    'auth/invalid-email': 'ユーザー名の形が正しくない。',
    'auth/too-many-requests': '試行回数が多すぎる。しばらく待ってからもう一度試してほしい。',
    'auth/provider-already-linked': '既にユーザー名を登録済み。',
    'auth/operation-not-allowed': 'Firebase でこのログイン方法が有効になっていない。',
    'auth/admin-restricted-operation': 'Firebase で匿名ログインが有効になっていない。',
    'auth/unauthorized-domain': `このドメイン(${location.hostname})が Firebase の承認済みドメインに登録されていない。`,
    'auth/network-request-failed': '通信できなかった。電波の状況を確認してほしい。',
    'auth/invalid-api-key': 'Firebase の API キーが正しくない。',
  };
  return `${map[code] ?? 'うまくいかなかった。'} (${code})`;
}

// ログアウト(ユーザー名でログイン中のときだけ使う)。ログアウト後は新しい匿名アカウントになる
export async function logout(): Promise<void> {
  if (auth) await signOut(auth);
}

// ---------- AI 例文 ----------
// サーバー(/api/example)に単語と意味を送り、AI で作った例文と和訳を受け取る
export const aiAvailable = firebaseEnabled;

export async function generateExample(word: string, meanings: string[]): Promise<{ en: string; ja: string }> {
  const user = auth?.currentUser;
  if (!user) throw new Error('ログインしていないため AI 例文を使えない。');
  let res: Response;
  try {
    res = await fetch('/api/example', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
      body: JSON.stringify({ word, meanings }),
    });
  } catch {
    throw new Error('通信できなかった。電波の状況を確認してほしい。');
  }
  const data = (await res.json().catch(() => ({}))) as { en?: string; ja?: string; error?: string };
  if (!res.ok || !data.en || !data.ja) throw new Error(data.error ?? `AI で例文を作れなかった。(${res.status})`);
  return { en: data.en, ja: data.ja };
}

// ---------- 単語データ ----------
const LOCAL_KEY = 'words-repository/words';
const localListeners = new Set<(words: Word[]) => void>();

function readLocal(): Word[] {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? '[]') as Word[];
  } catch {
    return [];
  }
}

function writeLocal(words: Word[]): void {
  localStorage.setItem(LOCAL_KEY, JSON.stringify(words));
  localListeners.forEach((cb) => cb(words));
}

// 単語一覧の変更を購読する。uid が null のときはローカルモード
export function watchWords(uid: string | null, cb: (words: Word[]) => void): () => void {
  if (db && uid) {
    return onSnapshot(collection(db, 'users', uid, 'words'), (snap) => {
      cb(snap.docs.map((d) => d.data() as Word));
    });
  }
  localListeners.add(cb);
  cb(readLocal());
  return () => localListeners.delete(cb);
}

// 追加・更新(ID が同じなら上書き)
export async function saveWord(uid: string | null, word: Word): Promise<void> {
  if (db && uid) {
    // オフライン時は await がサーバー到達まで返らないため待たない(ローカルには即反映される)
    void setDoc(doc(db, 'users', uid, 'words', word.id), word);
    return;
  }
  writeLocal([...readLocal().filter((w) => w.id !== word.id), word]);
}

export async function deleteWord(uid: string | null, id: string): Promise<void> {
  if (db && uid) {
    void deleteDoc(doc(db, 'users', uid, 'words', id));
    return;
  }
  writeLocal(readLocal().filter((w) => w.id !== id));
}
