// POST /api/photo : 英単語帳のページの写真から、見出しの英単語を読み取る(処理の本体は api/_photo.ts)
//   リクエスト: Authorization: Bearer <Firebase ID トークン>, 本文 { image: base64, mime: 'image/jpeg' など }
//   応答: { words: string[] }  写真はどこにも保存しない
//
// 必要な環境変数(AI 例文と共通): GEMINI_API_KEY, FIREBASE_SERVICE_ACCOUNT
// 任意: GEMINI_MODEL, PHOTO_DAILY_LIMIT_PER_USER(既定 10), PHOTO_DAILY_LIMIT_TOTAL(既定 100)
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { callGeminiPhoto, handlePhoto, type PhotoDeps } from './_photo.js';

const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const limits = {
  perUser: Number(process.env.PHOTO_DAILY_LIMIT_PER_USER) || 10,
  total: Number(process.env.PHOTO_DAILY_LIMIT_TOTAL) || 100,
};

const JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

function admin() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return null;
  try {
    const sa = JSON.parse(raw) as { project_id: string };
    const app = getApps()[0] ?? initializeApp({ credential: cert(sa as Parameters<typeof cert>[0]) });
    return { projectId: sa.project_id, db: getFirestore(app) };
  } catch (e) {
    console.error('FIREBASE_SERVICE_ACCOUNT is invalid', e);
    return null;
  }
}

function deps(a: NonNullable<ReturnType<typeof admin>>, apiKey: string): PhotoDeps {
  // photoUsage はサーバー専用(セキュリティルールで利用者からは読み書きできない)。例文の aiUsage とは別に数える
  const usage = a.db.collection('photoUsage');
  return {
    verifyToken: async (t) => {
      const { payload } = await jwtVerify(t, JWKS, {
        issuer: `https://securetoken.google.com/${a.projectId}`,
        audience: a.projectId,
        algorithms: ['RS256'],
      });
      if (!payload.sub) throw new Error('no sub');
      return payload.sub;
    },
    takeQuota: (uid, day, perUser, total) =>
      a.db.runTransaction(async (tx) => {
        const userRef = usage.doc(`${day}_${uid}`);
        const totalRef = usage.doc(`${day}__total`);
        const [u, t] = await Promise.all([tx.get(userRef), tx.get(totalRef)]);
        if ((u.get('count') ?? 0) >= perUser) return 'user' as const;
        if ((t.get('count') ?? 0) >= total) return 'total' as const;
        tx.set(userRef, { count: FieldValue.increment(1), day }, { merge: true });
        tx.set(totalRef, { count: FieldValue.increment(1), day }, { merge: true });
        return 'ok' as const;
      }),
    read: (image, mime) => callGeminiPhoto(image, mime, apiKey, MODEL),
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'POST だけ受け付ける。' });
    return;
  }
  const apiKey = process.env.GEMINI_API_KEY;
  const a = admin();
  if (!apiKey || !a) {
    res.status(503).json({ error: '写真の読み取りの準備ができていない(サーバーの設定が足りない)。' });
    return;
  }
  const r = await handlePhoto(req.headers.authorization, req.body, deps(a, apiKey), limits);
  res.status(r.status).json(r.body);
}
