// 講師が担当生徒の PIN(4桁の数字)を作り直す処理の本体。外部とのやり取りは Deps で受け取る(tests/pin.test.ts でテストする)。
//
// 守ること:
//   - 呼び出せるのは講師用のアカウント(ユーザー名@t.tangocho.local)で、プロフィールの役割も講師の人だけ
//   - 対象は、その講師の担当生徒(生徒が招待コードで作った users/{生徒}/teachers/{講師} がある)だけ
//   - 対象はユーザー名を登録済みの生徒(ユーザー名@tangocho.local)だけ。匿名の生徒には PIN が無い
//   - 新しい PIN はサーバーで乱数から作り、応答で講師の画面にだけ返す。保存も記録もしない
export const TEACHER_EMAIL = /^[a-z0-9_]{3,20}@t\.tangocho\.local$/;
export const STUDENT_EMAIL = /^([a-z0-9_]{3,20})@tangocho\.local$/;
export const PIN_PREFIX = 'tango-'; // src/store.ts と同じ(Firebase のパスワードは6文字以上必要)

export interface PinDeps {
  verifyToken(token: string): Promise<{ uid: string; email?: string }>;
  roleOf(uid: string): Promise<string | undefined>; // users/{uid}.role
  isLinked(studentUid: string, teacherUid: string): Promise<boolean>;
  emailOf(uid: string): Promise<string | undefined>; // Firebase Authentication に登録されたメールアドレス
  setPassword(uid: string, password: string): Promise<void>;
  log(entry: { studentUid: string; teacherUid: string }): Promise<void>; // 誰がいつ再設定したか(PIN は含めない)
  randomPin(): string;
}
export type PinResult = { status: number; body: Record<string, unknown> };

const fail = (status: number, error: string): PinResult => ({ status, body: { ok: false, error } });

export async function handleResetPin(deps: PinDeps, authorization: string | undefined, body: unknown): Promise<PinResult> {
  const token = authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return fail(401, 'ログインが必要');
  let caller: { uid: string; email?: string };
  try {
    caller = await deps.verifyToken(token);
  } catch {
    return fail(401, 'ログインの確認に失敗した。ログインし直してほしい');
  }
  if (!caller.email || !TEACHER_EMAIL.test(caller.email) || (await deps.roleOf(caller.uid)) !== 'teacher') {
    return fail(403, '講師用のアカウントでのみ使える');
  }
  const studentUid = (body as { studentUid?: unknown } | null)?.studentUid;
  if (typeof studentUid !== 'string' || !/^[A-Za-z0-9]{1,128}$/.test(studentUid)) return fail(400, '生徒の指定が正しくない');
  if (!(await deps.isLinked(studentUid, caller.uid))) return fail(403, '担当している生徒ではない');
  const username = (await deps.emailOf(studentUid))?.match(STUDENT_EMAIL)?.[1];
  if (!username) return fail(409, 'この生徒はまだユーザー名を登録していない（PIN が無い）');

  const pin = deps.randomPin();
  if (!/^\d{4}$/.test(pin)) return fail(500, 'PIN を作れなかった');
  await deps.setPassword(studentUid, PIN_PREFIX + pin);
  await deps.log({ studentUid, teacherUid: caller.uid });
  return { status: 200, body: { ok: true, username, pin } };
}
