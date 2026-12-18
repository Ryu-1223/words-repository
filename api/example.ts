// POST /api/example : 単語と意味から AI で例文を作る(Vercel のサーバーレス関数)
// GET  /api/example : 設定状況の確認用
//
// 必要な環境変数:
//   GEMINI_API_KEY            Google AI Studio で発行した Gemini API キー
//   FIREBASE_SERVICE_ACCOUNT  Firebase のサービスアカウント鍵(JSON をそのまま貼る)
// 任意:
//   GEMINI_MODEL                 使うモデル(既定 gemini-3.5-flash-lite)
//   AI_DAILY_LIMIT_PER_USER      1人あたり1日の回数(既定 20)
//   AI_DAILY_LIMIT_TOTAL         全体での1日の回数(既定 300)
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { callGemini, handleExample, type Deps, type Example } from './_core.js';

const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const limits = {
  perUser: Number(process.env.AI_DAILY_LIMIT_PER_USER) || 20,
  total: Number(process.env.AI_DAILY_LIMIT_TOTAL) || 300,
};

// Firebase の ID トークンを Google の公開鍵で検証する
// (firebase-admin/auth は Vercel の実行環境で読み込めない依存を含むため、jose で直接検証する)
const JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);
async function verifyIdToken(token: string, projectId: string): Promise<string> {
  const { payload } = await jwtVerify(token, JWKS, {
    issuer: `https://securetoken.google.com/${projectId}`,
    audience: projectId,
    algorithms: ['RS256'],
  });
  if (!payload.sub) throw new Error('no sub');
  return payload.sub; // = uid
}

// サービスアカウントで Firebase Admin を初期化する(未設定・不正なら null)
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

function deps(a: NonNullable<ReturnType<typeof admin>>, apiKey: string): Deps {
  // aiExamples / aiUsage はセキュリティルールで利用者からは読み書きできない(サーバーだけが使う)
  const examples = a.db.collection('aiExamples');
  const usage = a.db.collection('aiUsage');
  return {
    verifyToken: (t) => verifyIdToken(t, a.projectId),
    getCached: async (key) => {
      const d = await examples.doc(key).get();
      return d.exists ? ({ en: d.get('en'), ja: d.get('ja') } as Example) : null;
    },
    setCached: async (key, ex) => {
      await examples.doc(key).set({ ...ex, model: MODEL, createdAt: FieldValue.serverTimestamp() });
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
    generate: (word, meanings) => callGemini(word, meanings, apiKey, MODEL),
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const apiKey = process.env.GEMINI_API_KEY;
  const a = admin();
  if (req.method === 'GET') {
    // 設定状況だけを返す(値そのものは返さない)
    res.status(200).json({ geminiConfigured: Boolean(apiKey), firebaseAdminConfigured: Boolean(a), model: MODEL, limits });
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'POST だけ受け付ける。' });
    return;
  }
  if (!apiKey) {
    res.status(503).json({ error: 'AI 例文の準備ができていない(サーバーに GEMINI_API_KEY が設定されていない)。' });
    return;
  }
  if (!a) {
    res.status(503).json({ error: 'AI 例文の準備ができていない(サーバーの FIREBASE_SERVICE_ACCOUNT が未設定か正しくない)。' });
    return;
  }
  const r = await handleExample(req.headers.authorization, req.body, deps(a, apiKey), limits);
  res.status(r.status).json(r.body);
}
