// Firestore セキュリティルールのテスト(Firebase エミュレータが必要)
// 起動: firebase emulators:start --only auth,firestore --project demo-tangocho
// 実行: npx tsx --test tests/rules.emulator.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth, signInAnonymously } from 'firebase/auth';
import {
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  initializeFirestore,
  query,
  setDoc,
  Timestamp,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';

const apps: FirebaseApp[] = [];
// 利用者ごとに別の Firebase アプリを作り、それぞれ別人としてログインする
async function client(kind: 'anon' | { email: string }) {
  const app = initializeApp({ apiKey: 'fake', projectId: 'demo-tangocho' }, 'u' + apps.length + Math.random());
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = initializeFirestore(app, {});
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  const cred = kind === 'anon' ? await signInAnonymously(auth) : await createUserWithEmailAndPassword(auth, kind.email, 'password123');
  return { uid: cred.user.uid, db };
}
const ok = (p: Promise<unknown>) => assert.doesNotReject(p);
const denied = (p: Promise<unknown>) => assert.rejects(p, (e: { code?: string }) => e.code === 'permission-denied');
const word = (id: string, addedBy: string) => ({ id, word: id, meanings: ['m'], createdAt: Date.now(), addedBy });

test('講師・生徒・無関係の人の権限', async () => {
  const stamp = Date.now();
  const A = await client('anon'); // 生徒
  const B = await client('anon'); // 無関係の生徒
  const T = await client({ email: `t${stamp}@t.tangocho.local` }); // 講師
  const T2 = await client({ email: `u${stamp}@t.tangocho.local` }); // 別の講師

  // プロフィール: 本人だけ作れる。役割は後から変えられない
  await ok(setDoc(doc(A.db, 'users', A.uid), { role: 'student' }));
  await ok(setDoc(doc(B.db, 'users', B.uid), { role: 'student' }));
  await ok(setDoc(doc(T.db, 'users', T.uid), { role: 'teacher', username: 'sensei' }));
  await ok(setDoc(doc(T2.db, 'users', T2.uid), { role: 'teacher', username: 'other' }));
  await denied(setDoc(doc(B.db, 'users', A.uid), { role: 'student' }));
  await denied(setDoc(doc(A.db, 'users', A.uid), { role: 'teacher' }, { merge: true }));
  await denied(setDoc(doc(A.db, 'users', A.uid + 'x'), { role: 'admin' }));
  // 講師のプロフィールは講師用のアカウントだけが作れる(匿名・生徒のユーザー名では作れない)
  const C = await client('anon');
  await denied(setDoc(doc(C.db, 'users', C.uid), { role: 'teacher' }));
  const S = await client({ email: `s${stamp}@tangocho.local` });
  await denied(setDoc(doc(S.db, 'users', S.uid), { role: 'teacher' }));
  await ok(setDoc(doc(S.db, 'users', S.uid), { role: 'student' }));

  // 生徒は自分の単語帳を読み書きできる。他人・まだ担当でない講師はできない
  await ok(setDoc(doc(A.db, 'users', A.uid, 'words', 'apple'), word('apple', 'student')));
  await denied(getDoc(doc(B.db, 'users', A.uid, 'words', 'apple')));
  await denied(getDoc(doc(T.db, 'users', A.uid, 'words', 'apple')));
  // 通知の端末トークン: 本人だけ
  await ok(setDoc(doc(A.db, 'users', A.uid, 'pushTokens', 'tokA'), { token: 'tokA', createdAt: 1 }));
  await denied(getDoc(doc(B.db, 'users', A.uid, 'pushTokens', 'tokA')));
  // フォルダ: 本人は作れる、他人は読めない
  await ok(setDoc(doc(A.db, 'users', A.uid, 'folders', 'f1'), { id: 'f1', name: '英検', createdAt: 1 }));
  await denied(getDoc(doc(B.db, 'users', A.uid, 'folders', 'f1')));
  await denied(getDoc(doc(T.db, 'users', A.uid)));

  // 招待コード: 講師だけが自分名義で作れる
  const code = 'TEST' + String(stamp).slice(-4);
  const exp = Timestamp.fromMillis(Date.now() + 86400_000);
  await denied(setDoc(doc(A.db, 'invites', 'STUD01'), { teacherUid: A.uid, expiresAt: exp }));
  await denied(setDoc(doc(T.db, 'invites', 'FAKE01'), { teacherUid: T2.uid, expiresAt: exp }));
  await ok(setDoc(doc(T.db, 'invites', code), { teacherUid: T.uid, teacherName: 'sensei', expiresAt: exp }));
  await ok(setDoc(doc(T.db, 'invites', 'OLD' + code), { teacherUid: T.uid, expiresAt: Timestamp.fromMillis(Date.now() - 1000) }));
  // コードを知っていれば1件読めるが、他の講師のコード一覧は取れない
  await ok(getDoc(doc(A.db, 'invites', code)));
  await ok(getDocs(query(collection(T.db, 'invites'), where('teacherUid', '==', T.uid))));
  await denied(getDocs(query(collection(A.db, 'invites'), where('teacherUid', '==', T.uid))));
  await denied(getDocs(collection(A.db, 'invites')));

  // 担当関係: 無効・期限切れ・他の講師のコードでは作れない
  const link = (db: Firestore, student: string, teacher: string, c: string) => {
    const b = writeBatch(db);
    b.set(doc(db, 'users', student, 'teachers', teacher), { teacherUid: teacher, teacherName: 'x', code: c, joinedAt: 1 });
    b.set(doc(db, 'users', teacher, 'students', student), { studentUid: student, joinedAt: 1 });
    return b.commit();
  };
  await denied(link(A.db, A.uid, T.uid, 'NOPE00'));
  await denied(link(A.db, A.uid, T.uid, 'OLD' + code));
  await denied(link(A.db, A.uid, T2.uid, code));
  // 講師側の担当生徒だけを勝手に作ることもできない
  await denied(setDoc(doc(A.db, 'users', T.uid, 'students', A.uid), { studentUid: A.uid, joinedAt: 1 }));
  // 他人を勝手に生徒として登録できない
  await denied(link(B.db, A.uid, T.uid, code));
  // 正しいコードならつながる
  await ok(link(A.db, A.uid, T.uid, code));

  // 担当講師は生徒の単語帳とプロフィールを読め、単語を追加できる。プロフィールは書き換えられない
  await ok(getDoc(doc(T.db, 'users', A.uid, 'words', 'apple')));
  await ok(getDoc(doc(T.db, 'users', A.uid)));
  await ok(getDocs(collection(T.db, 'users', T.uid, 'students')));
  await ok(setDoc(doc(T.db, 'users', A.uid, 'words', 'banana'), word('banana', 'teacher')));
  // 担当講師でも生徒の通知トークンは読めない
  await denied(getDoc(doc(T.db, 'users', A.uid, 'pushTokens', 'tokA')));
  // 担当講師は生徒のフォルダを読み書きできる、別の講師はできない
  await ok(getDoc(doc(T.db, 'users', A.uid, 'folders', 'f1')));
  await ok(setDoc(doc(T.db, 'users', A.uid, 'folders', 'f2'), { id: 'f2', name: '旧単語帳', createdAt: 2 }));
  await denied(setDoc(doc(T2.db, 'users', A.uid, 'folders', 'f3'), { id: 'f3', name: 'x', createdAt: 3 }));
  await denied(setDoc(doc(T.db, 'users', A.uid), { displayName: 'hacked' }, { merge: true }));
  // 別の講師や無関係の生徒は相変わらず読めない
  await denied(getDoc(doc(T2.db, 'users', A.uid, 'words', 'apple')));
  await denied(getDoc(doc(B.db, 'users', A.uid, 'words', 'banana')));
  await denied(getDocs(collection(B.db, 'users', T.uid, 'students')));
  // 生徒は講師が追加した単語も削除できる
  await ok(deleteDoc(doc(A.db, 'users', A.uid, 'words', 'banana')));

  // 講師が担当を外すと、もう読めない
  const unlink = writeBatch(T.db);
  unlink.delete(doc(T.db, 'users', A.uid, 'teachers', T.uid));
  unlink.delete(doc(T.db, 'users', T.uid, 'students', A.uid));
  await ok(unlink.commit());
  await denied(getDoc(doc(T.db, 'users', A.uid, 'words', 'apple')));

  // サーバー専用のコレクションは利用者から読み書きできない
  await denied(getDoc(doc(A.db, 'aiExamples', 'x')));
  await denied(setDoc(doc(T.db, 'aiUsage', 'x'), { count: 0 }));

  await Promise.all(apps.map((a) => deleteApp(a)));
});
