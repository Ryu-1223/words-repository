// GET /api/notify : 復習の通知を送る(Vercel Cron から1日1回呼ばれる)
//
// 必要な環境変数:
//   CRON_SECRET               Vercel Cron が Authorization ヘッダーに付けて送る合言葉(16文字以上のランダムな文字列)
//   FIREBASE_SERVICE_ACCOUNT  Firebase のサービスアカウント鍵(例文の AI 生成と共通)
//
// 通知を受け取る設定にした利用者の端末トークンは users/{uid}/pushTokens/{token} にある。
// 利用者ごとに今日の復習の数を数え、1語以上あり、まだ今日の目標を達成していなければ通知する。
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { reminder, reviewCount, type GoalLike, type WordLike } from './_review.js';

function admin() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return null;
  try {
    const sa = JSON.parse(raw);
    const app = getApps()[0] ?? initializeApp({ credential: cert(sa) });
    return { db: getFirestore(app), messaging: getMessaging(app) };
  } catch (e) {
    console.error('FIREBASE_SERVICE_ACCOUNT is invalid', e);
    return null;
  }
}

// 端末トークンが無効になったことを示すエラー(この場合はトークンを消す)
const DEAD = new Set(['messaging/registration-token-not-registered', 'messaging/invalid-registration-token', 'messaging/invalid-argument']);

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
    res.status(401).json({ ok: false, error: secret ? 'unauthorized' : 'CRON_SECRET が未設定' });
    return;
  }
  const a = admin();
  if (!a) {
    res.status(500).json({ ok: false, error: 'FIREBASE_SERVICE_ACCOUNT が未設定または不正' });
    return;
  }

  // 利用者ごとに端末トークンをまとめる
  const tokenDocs = await a.db.collectionGroup('pushTokens').get();
  const byUser = new Map<string, { token: string; ref: FirebaseFirestore.DocumentReference }[]>();
  for (const d of tokenDocs.docs) {
    const uid = d.ref.parent.parent?.id;
    const token = d.get('token') as string | undefined;
    if (!uid || !token) continue;
    byUser.set(uid, [...(byUser.get(uid) ?? []), { token, ref: d.ref }]);
  }

  let sent = 0;
  let skipped = 0;
  let removed = 0;
  for (const [uid, tokens] of byUser) {
    const [profile, words] = await Promise.all([a.db.doc(`users/${uid}`).get(), a.db.collection(`users/${uid}/words`).get()]);
    const msg = reminder(
      reviewCount(words.docs.map((w) => w.data() as WordLike)),
      profile.get('goal') as GoalLike | undefined,
    );
    if (!msg) {
      skipped++;
      continue;
    }
    // データだけのメッセージを送り、表示は Service Worker (public/push-sw.js) が行う
    const result = await a.messaging.sendEachForMulticast({
      tokens: tokens.map((t) => t.token),
      data: { title: msg.title, body: msg.body, url: '/?tab=study' },
      webpush: { headers: { TTL: String(12 * 3600), Urgency: 'normal' } },
    });
    sent += result.successCount;
    await Promise.all(
      result.responses.map((r, i) => {
        if (r.success || !DEAD.has(r.error?.code ?? '')) return null;
        removed++;
        return tokens[i].ref.delete();
      }),
    );
  }
  res.status(200).json({ ok: true, users: byUser.size, sent, skipped, removed });
}
