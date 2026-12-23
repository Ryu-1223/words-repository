// AI 例文生成の中身。外部サービス(Firebase, Gemini)は deps として受け取り、テストで差し替えられるようにする
import { createHash } from 'node:crypto';

export interface Example {
  en: string;
  ja: string;
}

export interface Deps {
  verifyToken: (idToken: string) => Promise<string>; // ID トークンを検証して uid を返す
  getCached: (key: string) => Promise<Example | null>; // 生成済みの例文(全利用者で共有)
  setCached: (key: string, ex: Example) => Promise<void>;
  // 今日の利用回数を1増やす。上限を超えるなら増やさずに 'user' か 'total' を返す
  takeQuota: (uid: string, day: string, perUser: number, total: number) => Promise<'ok' | 'user' | 'total'>;
  generate: (word: string, meanings: string[]) => Promise<Example>;
}

export interface Limits {
  perUser: number;
  total: number;
}

export type Result = { status: number; body: Record<string, unknown> };

// 日本時間の日付 (YYYY-MM-DD)。1日の回数上限の区切りに使う
export function jstDay(now = new Date()): string {
  return new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

// 単語と意味の組み合わせごとにキャッシュする(多義語は意味によって例文が変わるため)
export function cacheKey(word: string, meanings: string[]): string {
  const norm = word.trim().toLowerCase().replace(/\s+/g, ' ');
  return createHash('sha1').update(norm + '\n' + [...meanings].sort().join('\n')).digest('hex');
}

// 入力を検証する。不正なら null
export function parseInput(body: unknown): { word: string; meanings: string[] } | null {
  if (!body || typeof body !== 'object') return null;
  const { word, meanings } = body as { word?: unknown; meanings?: unknown };
  if (typeof word !== 'string' || !/^[A-Za-z][A-Za-z0-9 '.,\-!?~]{0,59}$/.test(word.trim())) return null;
  if (!Array.isArray(meanings) || meanings.length === 0 || meanings.length > 5) return null;
  if (!meanings.every((m) => typeof m === 'string' && m.trim().length > 0 && m.length <= 100)) return null;
  return { word: word.trim(), meanings: meanings.map((m: string) => m.trim()) };
}

export async function handleExample(
  authHeader: string | undefined,
  body: unknown,
  deps: Deps,
  limits: Limits,
  now = new Date(),
): Promise<Result> {
  // 1. ログイン中の利用者か確認する(匿名ログインも可)
  const token = authHeader?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return { status: 401, body: { error: 'ログイン情報が無い。' } };
  let uid: string;
  try {
    uid = await deps.verifyToken(token);
  } catch {
    return { status: 401, body: { error: 'ログイン情報を確認できなかった。ページを再読み込みしてほしい。' } };
  }

  // 2. 入力の検証
  const input = parseInput(body);
  if (!input) return { status: 400, body: { error: '単語か意味の形が正しくない。' } };

  // 3. 生成済みならそれを返す(回数に数えない)
  const key = cacheKey(input.word, input.meanings);
  const cached = await deps.getCached(key);
  if (cached) return { status: 200, body: { ...cached, cached: true } };

  // 4. 1日の回数上限
  const q = await deps.takeQuota(uid, jstDay(now), limits.perUser, limits.total);
  if (q === 'user') return { status: 429, body: { error: `AI 例文は1日 ${limits.perUser} 回まで。明日また試してほしい。` } };
  if (q === 'total') return { status: 429, body: { error: '今日の AI 例文の作成回数が全体の上限に達した。明日また試してほしい。' } };

  // 5. 生成して保存する
  let ex: Example;
  try {
    ex = await deps.generate(input.word, input.meanings);
  } catch (e) {
    console.error('generate failed', e);
    return { status: 502, body: { error: 'AI で例文を作れなかった。少し待ってからもう一度試してほしい。' } };
  }
  await deps.setCached(key, ex);
  return { status: 200, body: { ...ex, cached: false } };
}

// ---------- Gemini ----------
export function buildPrompt(word: string, meanings: string[]): string {
  return [
    'あなたは日本の高校生・受験生向けの英語教材の編集者です。',
    `英単語・表現「${word}」を、次の意味で使った例文を1つ作ってください: ${meanings.join(' / ')}`,
    '条件:',
    '- 高校受験・大学受験の英文に出てきそうな自然な英語。1〜2文、合計25語以内。',
    `- 「${word}」(活用形も可)を必ず含める。その他の単語はなるべく平易にする。`,
    '- 和訳は自然な日本語で、例文の意味が正確に分かるものにする。',
    '- 固有名詞や時事的な話題、不適切な内容は避ける。',
    ...(word.trim().includes(' ')
      ? [
          `- 「${word}」は熟語なので、語の並びを崩さず熟語として使う(動詞は活用してよい)。`,
          "- one's / oneself / A / B / ~ などの記号は、文に合う具体的な語に置き換える。",
        ]
      : []),
  ].join('\n');
}

// Gemini API (generateContent) を呼び、{en, ja} を JSON で受け取る
export async function callGemini(
  word: string,
  meanings: string[],
  apiKey: string,
  model: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Example> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: buildPrompt(word, meanings) }] }],
      generationConfig: {
        temperature: 0.7,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: { en: { type: 'STRING' }, ja: { type: 'STRING' } },
          required: ['en', 'ja'],
        },
      },
    }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  const parsed = JSON.parse(text) as Partial<Example>;
  const en = String(parsed.en ?? '').trim();
  const ja = String(parsed.ja ?? '').trim();
  if (!en || !ja || en.length > 300 || ja.length > 300) throw new Error('Gemini returned an unexpected shape: ' + text.slice(0, 200));
  return { en, ja };
}
