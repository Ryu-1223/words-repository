// データ保存層。Firebase の設定があれば Firestore、無ければ localStorage を使う
import { initializeApp } from 'firebase/app';
import type { FirebaseError } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  linkWithPopup,
  linkWithRedirect,
  onAuthStateChanged,
  signInAnonymously,
  signInWithCredential,
  signOut,
  type OAuthCredential,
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
    })
  : null;

// ---------- 認証 ----------
// 初回は匿名ログインし、任意で Google アカウントに連携(リンク)できるようにする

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

const POPUP_UNAVAILABLE = ['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'];

// 連携の結果
export type LinkResult =
  | { kind: 'linked' } // 今の匿名アカウントに Google を連携した(データはそのまま)
  | { kind: 'redirect' } // リダイレクト方式に切り替えた(戻ってきてから結果が出る)
  | { kind: 'already-in-use'; credential: OAuthCredential; email: string }; // その Google アカウントは既に別のデータを持つ

// 既に使われている Google アカウントのエラーなら、切り替え用の情報を取り出す
function alreadyInUse(e: unknown): LinkResult | null {
  const code = (e as { code?: string }).code ?? '';
  if (code !== 'auth/credential-already-in-use' && code !== 'auth/email-already-in-use') return null;
  const credential = GoogleAuthProvider.credentialFromError(e as FirebaseError);
  if (!credential) return null;
  const email = (e as { customData?: { email?: string } }).customData?.email ?? '';
  return { kind: 'already-in-use', credential, email };
}

// 今の匿名アカウントを Google アカウントに連携する
export async function linkGoogle(): Promise<LinkResult> {
  const user = auth?.currentUser;
  if (!user) throw new Error('not signed in');
  const provider = new GoogleAuthProvider();
  try {
    await linkWithPopup(user, provider);
    await user.reload(); // isAnonymous などの表示を更新する
    return { kind: 'linked' };
  } catch (e) {
    const code = (e as { code?: string }).code ?? '';
    if (POPUP_UNAVAILABLE.includes(code)) {
      await linkWithRedirect(user, provider);
      return { kind: 'redirect' };
    }
    const r = alreadyInUse(e);
    if (r) return r;
    throw e;
  }
}

// リダイレクト方式の連携から戻ってきたときの結果を受け取る(何も無ければ null)
export async function checkRedirectResult(): Promise<LinkResult | null> {
  if (!auth) return null;
  try {
    const r = await getRedirectResult(auth);
    return r ? { kind: 'linked' } : null;
  } catch (e) {
    const r = alreadyInUse(e);
    if (r) return r;
    throw e;
  }
}

// 既存の Google アカウントに切り替える。今の匿名アカウントの単語は引き継ぎ先に統合する
// (切り替えると匿名アカウントのデータは読めなくなるため、先に手元の一覧を渡してもらう)
export async function switchToGoogle(credential: OAuthCredential, carry: Word[]): Promise<number> {
  if (!auth || !db) return 0;
  const { user } = await signInWithCredential(auth, credential);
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
    'auth/unauthorized-domain': `このドメイン(${location.hostname})が Firebase の承認済みドメインに登録されていない。`,
    'auth/operation-not-allowed': 'Firebase でこのログイン方法が有効になっていない。',
    'auth/admin-restricted-operation': 'Firebase で匿名ログインが有効になっていない。',
    'auth/popup-closed-by-user': 'Google の画面が閉じられた。',
    'auth/cancelled-popup-request': 'Google の画面が閉じられた。',
    'auth/provider-already-linked': '既に Google と連携済み。',
    'auth/network-request-failed': '通信できなかった。電波の状況を確認してほしい。',
    'auth/invalid-api-key': 'Firebase の API キーが正しくない。',
  };
  return `${map[code] ?? 'うまくいかなかった。'} (${code})`;
}

// ログアウト(Google 連携済みのときだけ使う)。ログアウト後は新しい匿名アカウントになる
export async function logout(): Promise<void> {
  if (auth) await signOut(auth);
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
