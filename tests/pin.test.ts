import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleResetPin, type PinDeps } from '../api/_pin.ts';

// 講師 t1 が生徒 s1(ユーザー名 keigo)を担当している状況
function fake(over: Partial<PinDeps> = {}) {
  const calls: { setPassword: [string, string][]; log: unknown[] } = { setPassword: [], log: [] };
  const users: Record<string, { email?: string; role?: string }> = {
    t1: { email: 'sensei@t.tangocho.local', role: 'teacher' },
    t2: { email: 'other@t.tangocho.local', role: 'teacher' },
    fake: { email: 'fake@tangocho.local', role: 'teacher' }, // 生徒用のアカウントで講師のプロフィールを作った人
    s1: { email: 'keigo@tangocho.local', role: 'student' },
    anon: { role: 'student' },
  };
  const deps: PinDeps = {
    verifyToken: async (t) => {
      if (!users[t]) throw new Error('bad token');
      return { uid: t, email: users[t].email };
    },
    roleOf: async (uid) => users[uid]?.role,
    isLinked: async (s, t) => t === 't1' && (s === 's1' || s === 'anon'),
    emailOf: async (uid) => users[uid]?.email,
    setPassword: async (uid, pw) => void calls.setPassword.push([uid, pw]),
    log: async (e) => void calls.log.push(e),
    randomPin: () => '0427',
    ...over,
  };
  return { deps, calls };
}

test('担当講師は担当生徒の PIN を作り直せる', async () => {
  const { deps, calls } = fake();
  const r = await handleResetPin(deps, 'Bearer t1', { studentUid: 's1' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true, username: 'keigo', pin: '0427' });
  assert.deepEqual(calls.setPassword, [['s1', 'tango-0427']]);
  assert.deepEqual(calls.log, [{ studentUid: 's1', teacherUid: 't1' }]); // 記録に PIN は含めない
});

test('講師でない・担当でない・ユーザー名が無い場合は作り直せない', async () => {
  const { deps, calls } = fake();
  const status = async (auth: string | undefined, body: unknown) => (await handleResetPin(deps, auth, body)).status;
  assert.equal(await status(undefined, { studentUid: 's1' }), 401);
  assert.equal(await status('Bearer nobody', { studentUid: 's1' }), 401);
  assert.equal(await status('Bearer s1', { studentUid: 's1' }), 403); // 生徒自身
  assert.equal(await status('Bearer fake', { studentUid: 's1' }), 403); // 講師用のアカウントでない
  assert.equal(await status('Bearer t2', { studentUid: 's1' }), 403); // 担当していない講師
  assert.equal(await status('Bearer t1', { studentUid: 'anon' }), 409); // 匿名の生徒には PIN が無い
  assert.equal(await status('Bearer t1', { studentUid: '../x' }), 400);
  assert.equal(await status('Bearer t1', null), 400);
  assert.equal(calls.setPassword.length, 0);
});
