// データ保存層。Firebase の設定があれば Firestore、無ければ localStorage を使う
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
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
export function watchUser(cb: (user: User | null) => void): () => void {
  if (!auth) {
    cb(null);
    return () => {};
  }
  return onAuthStateChanged(auth, cb);
}

export async function login(): Promise<void> {
  if (auth) await signInWithPopup(auth, new GoogleAuthProvider());
}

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
