// POST /api/reset-pin : 講師が担当生徒の PIN を作り直す(処理の本体は api/_pin.ts)
//   リクエスト: Authorization: Bearer <講師の Firebase ID トークン>, 本文 { studentUid }
//   応答: { ok: true, username, pin }  新しい PIN は講師の画面に表示するだけで、どこにも保存しない
//
// 必要な環境変数: FIREBASE_SERVICE_ACCOUNT (例文の AI 生成・通知と共通)
// パスワードの変更は Identity Toolkit の REST API をサービスアカウントで呼ぶ
// (firebase-admin/auth は Vercel の実行環境で読み込めない依存を含むため、api/example.ts と同じく使わない)
import { randomInt } from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { handleResetPin, type PinDeps } from './_pin.js';

const JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

function admin(): { app: App; projectId: string } | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return null;
  try {
    const sa = JSON.parse(raw) as { project_id: string };
    const app = getApps()[0] ?? initializeApp({ credential: cert(sa as Parameters<typeof cert>[0]) });
    return { app, projectId: sa.project_id };
  } catch (e) {
    console.error('FIREBASE_SERVICE_ACCOUNT is invalid', e);
    return null;
  }
}

// Identity Toolkit (Firebase Authentication の管理用 API) を呼ぶ
async function identityToolkit(app: App, projectId: string, method: string, body: unknown): Promise<Record<string, unknown>> {
  const credential = app.options.credential;
  if (!credential) throw new Error('no credential');
  const { access_token } = await credential.getAccessToken();
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${access_token}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`identitytoolkit ${method}: ${res.status}`);
  return (await res.json()) as Record<string, unknown>;
}

function deps(app: App, projectId: string): PinDeps {
  const db = getFirestore(app);
  return {
    verifyToken: async (t) => {
      const { payload } = await jwtVerify(t, JWKS, {
        issuer: `https://securetoken.google.com/${projectId}`,
        audience: projectId,
        algorithms: ['RS256'],
      });
      if (!payload.sub) throw new Error('no sub');
      return { uid: payload.sub, email: typeof payload.email === 'string' ? payload.email : undefined };
    },
    roleOf: async (uid) => (await db.doc(`users/${uid}`).get()).get('role') as string | undefined,
    isLinked: async (s, t) => (await db.doc(`users/${s}/teachers/${t}`).get()).exists,
    emailOf: async (uid) => {
      const r = await identityToolkit(app, projectId, 'lookup', { localId: [uid] });
      return (r.users as { email?: string }[] | undefined)?.[0]?.email;
    },
    setPassword: async (uid, password) => {
      await identityToolkit(app, projectId, 'update', { localId: uid, password });
    },
    // pinResets はサーバー専用(セキュリティルールで利用者からは読み書きできない)
    log: async ({ studentUid, teacherUid }) => {
      await db.collection('pinResets').add({ studentUid, teacherUid, at: FieldValue.serverTimestamp() });
    },
    randomPin: () => String(randomInt(0, 10000)).padStart(4, '0'),
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store'); // PIN を含む応答をどこにも残さない
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'POST のみ' });
    return;
  }
  const a = admin();
  if (!a) {
    res.status(500).json({ ok: false, error: 'FIREBASE_SERVICE_ACCOUNT が未設定または不正' });
    return;
  }
  try {
    const r = await handleResetPin(deps(a.app, a.projectId), req.headers.authorization, req.body);
    res.status(r.status).json(r.body);
  } catch (e) {
    console.error('reset-pin failed', e instanceof Error ? e.message : e);
    res.status(500).json({ ok: false, error: 'PIN を作り直せなかった' });
  }
}
