// 写真から英単語を読み取る処理の本体(/api/photo)。外部サービスは deps で受け取り、テストで差し替える。
// 写真は Gemini に渡して読み取るだけで、どこにも保存しない。
import { jstDay, type Limits, type Result } from './_core.js';

export interface PhotoDeps {
  verifyToken: (idToken: string) => Promise<string>; // ID トークンを検証して uid を返す
  // 今日の利用回数を1増やす(例文とは別の回数)。上限を超えるなら増やさずに 'user' か 'total' を返す
  takeQuota: (uid: string, day: string, perUser: number, total: number) => Promise<'ok' | 'user' | 'total'>;
  read: (image: string, mime: string) => Promise<string[]>; // Gemini が読み取った英単語(整える前)
}

const MIMES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_IMAGE_CHARS = 3_000_000; // base64 で約3MB(Vercel の受信上限 4.5MB に収める)
export const MAX_WORDS = 150;

// 入力を検証する。不正なら null
export function parsePhotoInput(body: unknown): { image: string; mime: string } | null {
  if (!body || typeof body !== 'object') return null;
  const { image, mime } = body as { image?: unknown; mime?: unknown };
  if (typeof mime !== 'string' || !MIMES.includes(mime)) return null;
  if (typeof image !== 'string' || image.length < 100 || image.length > MAX_IMAGE_CHARS || !/^[A-Za-z0-9+/]+=*$/.test(image)) return null;
  return { image, mime };
}

// 読み取った語を整える: 英字で始まる単語・熟語だけ残し、重複を除いて順番を保つ
export function cleanWords(raw: unknown[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of raw) {
    if (typeof r !== 'string') continue;
    // 曲がった引用符や全角の～を直し、前後の記号を取る(熟語の途中の空白・記号は残す)
    const w = r
      .replace(/[\u2018\u2019\u02bc]/g, "'")
      .replace(/～/g, '~')
      .replace(/[\u3000\s]+/g, ' ')
      .trim()
      .replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '');
    if (!/^[A-Za-z][A-Za-z '.\-~]{0,59}$/.test(w)) continue;
    // 文(6語より多い)は単語帳の見出しではないので除く(「as a matter of fact」などの熟語は残す)
    if (w.split(' ').length > 6) continue;
    const key = w.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(w);
    if (out.length >= MAX_WORDS) break;
  }
  return out;
}

export async function handlePhoto(authHeader: string | undefined, body: unknown, deps: PhotoDeps, limits: Limits, now = new Date()): Promise<Result> {
  const token = authHeader?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return { status: 401, body: { error: 'ログイン情報が無い。' } };
  let uid: string;
  try {
    uid = await deps.verifyToken(token);
  } catch {
    return { status: 401, body: { error: 'ログイン情報を確認できなかった。ページを再読み込みしてほしい。' } };
  }
  const input = parsePhotoInput(body);
  if (!input) return { status: 400, body: { error: '写真の形が正しくないか、大きすぎる。' } };

  const q = await deps.takeQuota(uid, jstDay(now), limits.perUser, limits.total);
  if (q === 'user') return { status: 429, body: { error: `写真の読み取りは1日 ${limits.perUser} 回まで。明日また試してほしい。` } };
  if (q === 'total') return { status: 429, body: { error: '今日の写真の読み取り回数が全体の上限に達した。明日また試してほしい。' } };

  let raw: string[];
  try {
    raw = await deps.read(input.image, input.mime);
  } catch (e) {
    console.error('photo read failed', e instanceof Error ? e.message : e);
    return { status: 502, body: { error: '写真を読み取れなかった。少し待ってからもう一度試してほしい。' } };
  }
  return { status: 200, body: { words: cleanWords(raw) } };
}

// ---------- Gemini ----------
export const PHOTO_PROMPT = [
  'これは日本の中高生・受験生が使う英単語帳や教科書のページの写真です。',
  'ページに載っている「覚える対象の英単語・英熟語(見出し語)」を、上から順に抜き出してください。',
  '条件:',
  '- 見出し語だけを返す。例文、訳語、発音記号、品詞、ページ番号、説明文は含めない。',
  '- 熟語は「look up to」「in spite of」のように1つの語句として返す。熟語の一部の語(例: up, of)だけを別に返さない。',
  "- 熟語の one's / oneself / A / B / ~ などの記号は、載っているとおりに含める(例: make up one's mind, take A for B)。",
  '- 活用形ではなく、載っている形のまま返す。',
  '- 英単語が見当たらなければ空の配列を返す。',
].join('\n');

export async function callGeminiPhoto(image: string, mime: string, apiKey: string, model: string, fetchImpl: typeof fetch = fetch): Promise<string[]> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ inline_data: { mime_type: mime, data: image } }, { text: PHOTO_PROMPT }] }],
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json',
        responseSchema: { type: 'OBJECT', properties: { words: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['words'] },
      },
    }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  const parsed = JSON.parse(text) as { words?: unknown };
  if (!Array.isArray(parsed.words)) throw new Error('Gemini returned an unexpected shape: ' + text.slice(0, 200));
  return parsed.words as string[];
}
