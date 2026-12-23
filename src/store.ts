// データ保存層。Firebase の設定があれば Firestore、無ければ localStorage を使う
import { initializeApp } from 'firebase/app';
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  linkWithCredential,
  onAuthStateChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  updateCurrentUser,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  initializeFirestore,
  onSnapshot,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  setDoc,
  Timestamp,
  where,
  writeBatch,
  type DocumentReference,
  type DocumentSnapshot,
  type Query,
  type QuerySnapshot,
} from 'firebase/firestore';
import type { Folder, GoalStats, Invite, Profile, Role, StudentLink, TeacherLink, Word } from './types';

const env = import.meta.env;
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: env.VITE_FIREBASE_APP_ID as string | undefined,
  // 通知(Cloud Messaging)に必要な送信者 ID は appId ("1:<送信者ID>:web:...") の2番目の値
  messagingSenderId: (env.VITE_FIREBASE_APP_ID as string | undefined)?.split(':')[1],
};

// 環境変数が設定されているときだけ Firebase を使う
export const firebaseEnabled = Boolean(config.apiKey && config.projectId);

const app = firebaseEnabled ? initializeApp(config) : null;
export const firebaseApp = app; // 通知(src/push.ts)で使う
const auth = app ? getAuth(app) : null;
// 講師と生徒の両方のアカウントを持つ人のために、この端末で使っている「もう1つのアカウント」の
// ログイン状態を、別の Firebase アプリに入れて残しておく(Firebase がブラウザに保存するのは
// ログイン状態のトークンだけで、パスワードや PIN は保存しない)。切り替えは2つのログイン状態の入れ替え
const otherAuth: Auth | null = app ? getAuth(initializeApp(config, 'tangocho-other-account')) : null;
// オフラインでも読み書きでき、復帰時に自動で同期されるようにローカルキャッシュを有効化
const db = app
  ? initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      ignoreUndefinedProperties: true, // 例文が無い単語などで undefined の項目を保存しない
    })
  : null;

// 開発・テスト用: VITE_USE_EMULATOR=1 なら手元の Firebase エミュレータに接続する
if (auth && db && env.VITE_USE_EMULATOR === '1') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  if (otherAuth) connectAuthEmulator(otherAuth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

// Firestore の購読。ログイン中のアカウントを切り替えた直後は、Firestore がまだ前のアカウントの
// ログイン状態で問い合わせて権限エラーになり購読が止まることがあるため、権限エラーなら少し待って数回やり直す
function liveSnapshot<T>(target: Query<T>, next: (snap: QuerySnapshot<T>) => void, onError?: (e: unknown) => void): () => void;
function liveSnapshot<T>(target: DocumentReference<T>, next: (snap: DocumentSnapshot<T>) => void, onError?: (e: unknown) => void): () => void;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function liveSnapshot(target: any, next: (snap: any) => void, onError?: (e: unknown) => void): () => void {
  let unsub = () => {};
  let stopped = false;
  let tries = 0;
  const start = () => {
    unsub = onSnapshot(
      target,
      (snap: unknown) => {
        tries = 0;
        next(snap);
      },
      (e: { code?: string }) => {
        if (!stopped && e.code === 'permission-denied' && tries < 4) {
          tries++;
          setTimeout(() => !stopped && start(), 300 * tries);
        } else onError?.(e);
      },
    );
  };
  start();
  return () => {
    stopped = true;
    unsub();
  };
}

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
    // 別のアカウントに切り替わったら(ユーザー名でのログイン・講師としてのログイン・PIN の再設定で
    // ログアウトされた場合など)、前のアカウントで受け取る設定にした通知のトークンを無効にする。
    // ログインに失敗したときは切り替わらないので、通知もそのまま残る。
    // この端末に残してある「もう1つのアカウント」のトークンは、本人の別アカウントなので残す
    const owner = localStorage.getItem(PUSH_UID_KEY);
    if (u && owner && owner !== u.uid) {
      void (async () => {
        if (otherAuth) await otherAuth.authStateReady();
        if (owner !== otherAuth?.currentUser?.uid) await releasePushToken();
      })();
    }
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

const TEACHER_DOMAIN = 't.tangocho.local'; // 講師は生徒と別の名前空間にする
const toEmail = (username: string) => `${username}@${EMAIL_DOMAIN}`;
const toTeacherEmail = (username: string) => `${username}@${TEACHER_DOMAIN}`;
// 講師用のアカウントでログインしているか(プロフィールを読む前に判断するため)
export const isTeacherUser = (user: User | null) => user?.email?.endsWith('@' + TEACHER_DOMAIN) ?? false;
export const isValidTeacherPassword = (pw: string) => pw.length >= 8 && pw.length <= 64;
const toPassword = (pin: string) => PIN_PREFIX + pin;

// ログイン中のユーザー名(匿名なら null)
export function usernameOf(user: User | null): string | null {
  const email = user?.email;
  if (email?.endsWith('@' + EMAIL_DOMAIN)) return email.slice(0, -EMAIL_DOMAIN.length - 1);
  if (email?.endsWith('@' + TEACHER_DOMAIN)) return email.slice(0, -TEACHER_DOMAIN.length - 1);
  return null;
}

// 今の匿名アカウントにユーザー名とパスワードを登録する(データはそのまま引き継がれる)
export async function registerUsername(username: string, pin: string): Promise<void> {
  const user = auth?.currentUser;
  if (!user) throw new Error('not signed in');
  await linkWithCredential(user, EmailAuthProvider.credential(toEmail(username), toPassword(pin)));
  await user.reload(); // isAnonymous / email の表示を更新する
  if (db) await setDoc(doc(db, 'users', user.uid), { username }, { merge: true });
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
    'auth/weak-password': 'パスワードが短すぎる。8文字以上にしてほしい。',
    'permission-denied': '権限が無い。Firebase のセキュリティルールが古い可能性がある。',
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
// もう1つのアカウントが残してあれば、ログアウト後はそのアカウントに切り替わる
export async function logout(): Promise<void> {
  // 前のアカウントの復習通知がこの端末に届き続けないようにする(もう1つのアカウントのトークンは残す)
  const owner = localStorage.getItem(PUSH_UID_KEY);
  if (!owner || owner === auth?.currentUser?.uid) await releasePushToken();
  if (!auth) return;
  const other = otherAuth?.currentUser;
  if (otherAuth && other) {
    await updateCurrentUser(auth, other);
    await signOut(otherAuth);
  } else {
    await signOut(auth);
  }
}

// ---------- 講師と生徒の両方のアカウントを持つ人の切り替え ----------
export interface OtherAccount {
  uid: string;
  username: string;
  role: Role;
}
const describe = (u: User | null | undefined): OtherAccount | null =>
  u && !u.isAnonymous ? { uid: u.uid, username: usernameOf(u) ?? '', role: isTeacherUser(u) ? 'teacher' : 'student' } : null;

// この端末に残してある「もう1つのアカウント」(無ければ null)。2つ目が登録されたときだけ切り替えを出すのに使う
export function watchOtherAccount(cb: (a: OtherAccount | null) => void): () => void {
  if (!otherAuth) {
    cb(null);
    return () => {};
  }
  return onAuthStateChanged(otherAuth, (u) => cb(describe(u)));
}

// もう1つのアカウントに切り替える(今のアカウントはもう1つのアカウントとして残る)
export async function switchAccount(): Promise<void> {
  if (!auth || !otherAuth) return;
  const target = otherAuth.currentUser;
  const cur = auth.currentUser;
  if (!target) return;
  // 先に今のアカウントを残す側へ入れてから切り替える(通知のトークンを誤って消さない順番)
  if (cur && !cur.isAnonymous) await updateCurrentUser(otherAuth, cur);
  else await signOut(otherAuth);
  await updateCurrentUser(auth, target);
}

// もう1つのアカウントをこの端末から外す(ログアウトと同じ。単語帳は消えない)
export async function forgetOtherAccount(): Promise<void> {
  if (otherAuth) await signOut(otherAuth);
}

// 名前のあるアカウントでログイン中に別のアカウントへログインするとき、今のアカウントを残しておく。
// ログインに失敗したら元に戻す
async function keepingCurrent(signIn: () => Promise<void>): Promise<void> {
  const cur = auth?.currentUser;
  if (!otherAuth || !cur || cur.isAnonymous) return signIn();
  const prevOther = otherAuth.currentUser;
  await updateCurrentUser(otherAuth, cur);
  try {
    await signIn();
  } catch (e) {
    if (prevOther) await updateCurrentUser(otherAuth, prevOther).catch(() => {});
    else await signOut(otherAuth).catch(() => {});
    throw e;
  }
}

// ---------- 役割(講師・生徒)とプロフィール ----------
// users/{uid} に役割と表示名を持つ。プロフィールが無い既存の利用者は生徒として扱い、自動で作る

export function watchProfile(user: User, cb: (p: Profile | null) => void): () => void {
  if (!db) {
    // ローカルモード: 目標の記録だけ localStorage に持つ
    const emit = () => cb({ role: 'student', goal: readLocalGoal() });
    localGoalListeners.add(emit);
    emit();
    return () => localGoalListeners.delete(emit);
  }
  const ref = doc(db, 'users', user.uid);
  // 講師は登録時に自分でプロフィールを作るので、生徒(匿名・生徒のユーザー名)のときだけ自動作成する
  const isTeacherEmail = user.email?.endsWith('@' + TEACHER_DOMAIN) ?? false;
  return liveSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        cb(snap.data() as Profile);
        return;
      }
      cb(null);
      if (!isTeacherEmail) {
        const p: Profile = { role: 'student', createdAt: Date.now() };
        const name = usernameOf(user);
        if (name) p.username = name;
        void setDoc(ref, p).catch(() => {});
      }
    },
    () => cb(null),
  );
}

// 生徒の表示名(講師の画面に出る名前)を変える
export async function setDisplayName(uid: string, displayName: string): Promise<void> {
  if (db) await setDoc(doc(db, 'users', uid), { displayName }, { merge: true });
}

export const profileName = (p: Profile | null | undefined) => p?.displayName || p?.username || '名前未設定';

// 講師として新規登録する(新しいアカウントを作る。生徒としての匿名アカウントとは別)
export async function teacherSignUp(username: string, password: string): Promise<void> {
  if (!auth || !db) return;
  const a = auth;
  const d = db;
  await keepingCurrent(async () => {
    const { user } = await createUserWithEmailAndPassword(a, toTeacherEmail(username), password);
    const p: Profile = { role: 'teacher', username, createdAt: Date.now() };
    await setDoc(doc(d, 'users', user.uid), p);
  });
}

export async function teacherLogin(username: string, password: string): Promise<void> {
  const a = auth;
  if (a) await keepingCurrent(async () => void (await signInWithEmailAndPassword(a, toTeacherEmail(username), password)));
}

// ---------- 招待コードと担当関係 ----------
const CODE_CHARS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // 読み間違えやすい 0/O, 1/I/L を除く
const INVITE_DAYS = 7;

export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^0-9A-Z]/g, '');
}

// 講師: 招待コードを発行する(7日間有効、期限内なら何人でも使える)
export async function createInvite(teacherUid: string, teacherName: string): Promise<string> {
  if (!db) throw new Error('Firebase が無効');
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  const code = [...bytes].map((b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
  await setDoc(doc(db, 'invites', code), {
    teacherUid,
    teacherName,
    createdAt: Timestamp.now(),
    expiresAt: Timestamp.fromMillis(Date.now() + INVITE_DAYS * 86400_000),
  });
  return code;
}

export function watchInvites(teacherUid: string, cb: (list: Invite[]) => void): () => void {
  if (!db) return () => {};
  return liveSnapshot(query(collection(db, 'invites'), where('teacherUid', '==', teacherUid)), (snap) =>
    cb(
      snap.docs
        .map((d) => ({ code: d.id, expiresAt: (d.get('expiresAt') as Timestamp).toMillis() }))
        .sort((a, b) => b.expiresAt - a.expiresAt),
    ),
  );
}

export async function deleteInvite(code: string): Promise<void> {
  if (db) await deleteDoc(doc(db, 'invites', code));
}

// 生徒: 招待コードで講師とつながる。担当関係を生徒側・講師側の両方に作る
export async function joinTeacher(studentUid: string, rawCode: string): Promise<string> {
  if (!db) throw new Error('Firebase が無効');
  const code = normalizeCode(rawCode);
  const inv = await getDoc(doc(db, 'invites', code));
  if (!inv.exists()) throw new Error('招待コードが見つからない。入力を確かめてほしい。');
  const teacherUid = inv.get('teacherUid') as string;
  const teacherName = (inv.get('teacherName') as string) ?? '';
  if ((inv.get('expiresAt') as Timestamp).toMillis() < Date.now()) throw new Error('招待コードの期限が切れている。講師に新しいコードをもらってほしい。');
  if (teacherUid === studentUid) throw new Error('自分の招待コードは使えない。');
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', studentUid, 'teachers', teacherUid), { teacherUid, teacherName, code, joinedAt: Date.now() });
  batch.set(doc(db, 'users', teacherUid, 'students', studentUid), { studentUid, joinedAt: Date.now() });
  await batch.commit();
  return teacherName;
}

// 担当関係を解除する(生徒・講師のどちらからでも)
export async function unlink(studentUid: string, teacherUid: string): Promise<void> {
  if (!db) return;
  const batch = writeBatch(db);
  batch.delete(doc(db, 'users', studentUid, 'teachers', teacherUid));
  batch.delete(doc(db, 'users', teacherUid, 'students', studentUid));
  await batch.commit();
}

export function watchMyTeachers(studentUid: string, cb: (list: TeacherLink[]) => void): () => void {
  if (!db) return () => {};
  return liveSnapshot(collection(db, 'users', studentUid, 'teachers'), (snap) => cb(snap.docs.map((d) => d.data() as TeacherLink)));
}

export function watchStudents(teacherUid: string, cb: (list: StudentLink[]) => void): () => void {
  if (!db) return () => {};
  return liveSnapshot(collection(db, 'users', teacherUid, 'students'), (snap) =>
    cb(snap.docs.map((d) => d.data() as StudentLink).sort((a, b) => a.joinedAt - b.joinedAt)),
  );
}

// 生徒のプロフィールを購読する(講師の画面で名前を出すため。生徒が名前を変えたら反映される)
export function watchProfileOf(uid: string, cb: (p: Profile | null) => void): () => void {
  if (!db) return () => {};
  return liveSnapshot(
    doc(db, 'users', uid),
    (snap) => cb(snap.exists() ? (snap.data() as Profile) : null),
    () => cb(null),
  );
}

export type { Role };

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

// ---------- 写真から英単語を読み取る ----------
// 写真を長い辺 1600px の JPEG に縮めてから /api/photo に送る(Vercel の受信上限に収め、通信量も減らす)。
// 写真はサーバーで読み取りに使うだけで、どこにも保存されない
const PHOTO_MAX_SIDE = 1600;
async function shrinkPhoto(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
  return dataUrl.slice(dataUrl.indexOf(',') + 1); // base64 の部分だけ
}

export async function readPhotoWords(file: File): Promise<string[]> {
  const user = auth?.currentUser;
  if (!user) throw new Error('ログインしていないため写真の読み取りを使えない。');
  let image: string;
  try {
    image = await shrinkPhoto(file);
  } catch {
    throw new Error('この写真は開けなかった。別の写真で試してほしい。');
  }
  let res: Response;
  try {
    res = await fetch('/api/photo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
      body: JSON.stringify({ image, mime: 'image/jpeg' }),
    });
  } catch {
    throw new Error('通信できなかった。電波の状況を確認してほしい。');
  }
  const data = (await res.json().catch(() => ({}))) as { words?: string[]; error?: string };
  if (!res.ok || !Array.isArray(data.words)) throw new Error(data.error ?? `写真を読み取れなかった。(${res.status})`);
  return data.words;
}

// ---------- PIN の再設定(講師 → 担当生徒) ----------
// サーバー(/api/reset-pin)が新しい PIN を乱数で作って生徒のパスワードを変え、講師の画面にだけ返す
export async function resetStudentPin(studentUid: string): Promise<{ username: string; pin: string }> {
  const user = auth?.currentUser;
  if (!user) throw new Error('ログインしていない。');
  let res: Response;
  try {
    res = await fetch('/api/reset-pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
      body: JSON.stringify({ studentUid }),
      cache: 'no-store',
    });
  } catch {
    throw new Error('通信できなかった。電波の状況を確認してほしい。');
  }
  const data = (await res.json().catch(() => ({}))) as { username?: string; pin?: string; error?: string };
  if (!res.ok || !data.username || !data.pin) throw new Error(data.error ?? `PIN を作り直せなかった。(${res.status})`);
  return { username: data.username, pin: data.pin };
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
    return liveSnapshot(collection(db, 'users', uid, 'words'), (snap) => {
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

// ---------- フォルダ ----------
const LOCAL_FOLDERS_KEY = 'tangocho-folders';
const folderListeners = new Set<(f: Folder[]) => void>();
const readLocalFolders = (): Folder[] => {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_FOLDERS_KEY) ?? '[]') as Folder[];
  } catch {
    return [];
  }
};
const writeLocalFolders = (list: Folder[]) => {
  localStorage.setItem(LOCAL_FOLDERS_KEY, JSON.stringify(list));
  folderListeners.forEach((cb) => cb(list));
};
const byCreated = (list: Folder[]) => [...list].sort((a, b) => a.createdAt - b.createdAt);

// フォルダ一覧の変更を購読する(作成順)
export function watchFolders(uid: string | null, cb: (folders: Folder[]) => void): () => void {
  if (db && uid) {
    return liveSnapshot(collection(db, 'users', uid, 'folders'), (snap) => cb(byCreated(snap.docs.map((d) => d.data() as Folder))));
  }
  const wrapped = (f: Folder[]) => cb(byCreated(f));
  folderListeners.add(wrapped);
  wrapped(readLocalFolders());
  return () => folderListeners.delete(wrapped);
}

// フォルダ名の検査: 前後の空白を除き、空・同名は不可。問題があれば理由を返す
export function folderNameError(name: string, folders: Folder[], selfId?: string): string {
  const n = name.trim();
  if (!n) return 'フォルダ名を入力する';
  if (n.length > 30) return 'フォルダ名は30文字以内';
  if (n === '未分類' || folders.some((f) => f.name === n && f.id !== selfId)) return '同じ名前のフォルダがある';
  return '';
}

// 作成・名前変更(ID が同じなら上書き)
export async function saveFolder(uid: string | null, folder: Folder): Promise<void> {
  const f = { ...folder, name: folder.name.trim() };
  if (db && uid) {
    void setDoc(doc(db, 'users', uid, 'folders', f.id), f);
    return;
  }
  writeLocalFolders([...readLocalFolders().filter((x) => x.id !== f.id), f]);
}

export const newFolderId = () => 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// フォルダを削除する。中の単語は消さずに未分類へ移す
export async function deleteFolder(uid: string | null, id: string, words: Word[]): Promise<void> {
  const inside = words.filter((w) => w.folderId === id);
  if (db && uid) {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'folders', id));
    for (const w of inside) batch.update(doc(db, 'users', uid, 'words', w.id), { folderId: null });
    void batch.commit();
    return;
  }
  writeLocalFolders(readLocalFolders().filter((x) => x.id !== id));
  writeLocal(readLocal().map((w) => (w.folderId === id ? { ...w, folderId: null } : w)));
}

// 単語とフォルダをまとめて書き込む(旧単語帳の取り込み用)。1回の書き込みは400件ずつに分ける
export async function bulkImport(uid: string, folders: Folder[], words: Word[], onProgress?: (done: number) => void): Promise<void> {
  if (!db) throw new Error('Firebase が設定されていない');
  const ops: [string, string, object][] = [
    ...folders.map((f) => ['folders', f.id, f] as [string, string, object]),
    ...words.map((w) => ['words', w.id, w] as [string, string, object]),
  ];
  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    for (const [col, id, data] of ops.slice(i, i + 400)) batch.set(doc(db, 'users', uid, col, id), data);
    await batch.commit(); // 取り込みはサーバーに届いたことを確かめながら進める
    onProgress?.(Math.min(i + 400, ops.length));
  }
}

// ---------- 毎日の目標 ----------
const LOCAL_GOAL_KEY = 'tangocho-goal';
const localGoalListeners = new Set<() => void>();
function readLocalGoal(): GoalStats | undefined {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_GOAL_KEY) ?? 'null') ?? undefined;
  } catch {
    return undefined;
  }
}

// 目標の記録を保存する(本人のプロフィール users/{uid} の goal)
export async function saveGoal(uid: string | null, goal: GoalStats): Promise<void> {
  if (db && uid) {
    void setDoc(doc(db, 'users', uid), { goal }, { merge: true });
    return;
  }
  localStorage.setItem(LOCAL_GOAL_KEY, JSON.stringify(goal));
  localGoalListeners.forEach((f) => f());
}

// ---------- 複数の単語をまとめて操作 ----------
// 1回の書き込みは400件ずつに分ける(Firestore の一括書き込みの上限は500件)
async function chunkedBatch(uid: string, ids: string[], apply: (batch: ReturnType<typeof writeBatch>, ref: ReturnType<typeof doc>) => void) {
  if (!db) return;
  for (let i = 0; i < ids.length; i += 400) {
    const batch = writeBatch(db);
    for (const id of ids.slice(i, i + 400)) apply(batch, doc(db, 'users', uid, 'words', id));
    void batch.commit(); // オフラインでもローカルには即反映される
  }
}

// 選んだ単語をフォルダへ移す(null = 未分類)
export async function moveWords(uid: string | null, ids: string[], folderId: string | null): Promise<void> {
  if (db && uid) return chunkedBatch(uid, ids, (b, ref) => b.update(ref, { folderId }));
  const set = new Set(ids);
  writeLocal(readLocal().map((w) => (set.has(w.id) ? { ...w, folderId } : w)));
}

// 選んだ単語を削除する
export async function deleteWords(uid: string | null, ids: string[]): Promise<void> {
  if (db && uid) return chunkedBatch(uid, ids, (b, ref) => b.delete(ref));
  const set = new Set(ids);
  writeLocal(readLocal().filter((w) => !set.has(w.id)));
}

// ---------- 通知の端末トークン ----------
// users/{uid}/pushTokens/{token}: 本人だけが読み書きでき、送信はサーバー(api/notify.ts)が行う
// この端末で通知を受け取る設定にしたときのトークンと、そのときのアカウント
const PUSH_TOKEN_KEY = 'tangocho-push-token';
const PUSH_UID_KEY = 'tangocho-push-uid';
// この端末の通知のトークン(今のアカウントで受け取る設定にしたときだけ。もう1つのアカウントのものは返さない)
export const localPushToken = () => {
  const owner = localStorage.getItem(PUSH_UID_KEY);
  return !owner || owner === auth?.currentUser?.uid ? localStorage.getItem(PUSH_TOKEN_KEY) : null;
};

export async function savePushToken(uid: string, token: string): Promise<void> {
  if (!db) return;
  await setDoc(doc(db, 'users', uid, 'pushTokens', token), { token, createdAt: Date.now() });
  localStorage.setItem(PUSH_TOKEN_KEY, token);
  localStorage.setItem(PUSH_UID_KEY, uid);
}

// 通信できないときに待ち続けないよう、一定時間で諦める
const withTimeout = (p: Promise<unknown>, ms: number) =>
  Promise.race([p.catch(() => {}), new Promise((r) => setTimeout(r, ms))]);

// この端末の通知をやめる: Firestore のトークンを消し(ログイン中のアカウントのものだけ消せる)、
// トークン自体も無効にする。無効にしたトークンは、消し損ねて残っていても送信時にサーバーが削除する。
// ログアウト・アカウントの切り替え・通知をやめるときに呼ぶ
export async function releasePushToken(): Promise<void> {
  const token = localStorage.getItem(PUSH_TOKEN_KEY);
  const owner = localStorage.getItem(PUSH_UID_KEY);
  localStorage.removeItem(PUSH_TOKEN_KEY);
  localStorage.removeItem(PUSH_UID_KEY);
  if (!token || !app) return;
  const current = auth?.currentUser?.uid;
  const jobs: Promise<unknown>[] = [
    import('firebase/messaging').then(({ deleteToken, getMessaging }) => deleteToken(getMessaging(app))),
  ];
  // owner が無いのは以前の版で保存したトークン(今のアカウントのものとみなす)
  if (db && current && (!owner || owner === current)) {
    jobs.push(deleteDoc(doc(db, 'users', current, 'pushTokens', token)));
  }
  // 片方が失敗しても、もう片方(特に Firestore の削除がサーバーに届くまで)は待つ
  await withTimeout(Promise.all(jobs.map((j) => j.catch(() => {}))), 4000);
}
