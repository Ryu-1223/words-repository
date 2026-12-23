import { isPhrase, normalizeTerm, type DictEntry, type ExamplePair } from './types';

// 頭文字ごとの辞書ファイルを必要になった時点で読み込み、メモリに保持する
const cache = new Map<string, Promise<DictEntry[]>>();

function load(letter: string): Promise<DictEntry[]> {
  let p = cache.get(letter);
  if (!p) {
    p = fetch(`/dict/${letter}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<DictEntry[]>) : []))
      .catch(() => {
        cache.delete(letter); // 通信失敗時は次回に再試行できるようにする
        return [];
      });
    cache.set(letter, p);
  }
  return p;
}

// Tatoeba の英日対訳例文。頭2文字ごとのファイルを必要になった時点で読み込む
const exCache = new Map<string, Promise<Record<string, ExamplePair[]>>>();

export async function examplesFor(word: string): Promise<ExamplePair[]> {
  const w = normalizeTerm(word).toLowerCase();
  if (!/^[a-z]/.test(w)) return [];
  const key = w.slice(0, 2).replace(/[^a-z]/g, '_');
  let p = exCache.get(key);
  if (!p) {
    p = fetch(`/ex/${key}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<Record<string, ExamplePair[]>>) : {}))
      .catch(() => {
        exCache.delete(key);
        return {};
      });
    exCache.set(key, p);
  }
  return (await p)[w] ?? [];
}

// よく使う熟語の一覧([熟語, 頻度順位])。熟語の2語目以降から探すときに使う
let phraseIndex: Promise<[string, number][]> | null = null;
function loadPhrases(): Promise<[string, number][]> {
  if (!phraseIndex) {
    phraseIndex = fetch('/dict/phrases.json')
      .then((r) => (r.ok ? (r.json() as Promise<[string, number][]>) : []))
      .catch(() => {
        phraseIndex = null;
        return [];
      });
  }
  return phraseIndex;
}

// 入力途中の文字列から候補を返す(よく使われる単語を優先)
// 「look forward」のような熟語の途中まで、「spite」のような熟語の2語目以降からでも熟語の候補を出す
export async function suggest(input: string, exclude: Set<string>, limit = 8): Promise<DictEntry[]> {
  const q = normalizeTerm(input).toLowerCase();
  if (!/^[a-z]/.test(q)) return [];
  const entries = await load(q[0]);
  const hit = entries.filter((e) => e[0].toLowerCase().startsWith(q) && !exclude.has(e[0].toLowerCase()));
  // 3文字以上の1語なら、その語で始まる語を2語目以降に含む熟語も候補に足す(先頭一致の候補より後ろに並べる)
  let inner: DictEntry[] = [];
  if (q.length >= 3 && !q.includes(' ') && hit.length < limit) {
    const names = (await loadPhrases())
      .filter(([p]) => {
        const lower = p.toLowerCase();
        return !lower.startsWith(q) && lower.split(' ').slice(1).some((t) => t.startsWith(q)) && !exclude.has(lower);
      })
      .slice(0, limit - hit.length)
      .map(([p]) => p);
    inner = (await Promise.all(names.map((p) => lookup(p)))).filter((e): e is DictEntry => !!e);
  }
  hit.sort((a, b) => {
    // 完全一致を最優先、次に頻度順位(0 は順位不明なので最後)、最後に短い順
    const ea = a[0].toLowerCase() === q ? 0 : 1;
    const eb = b[0].toLowerCase() === q ? 0 : 1;
    if (ea !== eb) return ea - eb;
    const ra = a[5] || 1e9;
    const rb = b[5] || 1e9;
    return ra - rb || a[0].length - b[0].length;
  });
  return [...hit.slice(0, limit), ...inner].slice(0, limit);
}

export { isPhrase };

// 辞書の意味文字列を、選択肢として表示する単位に分割して整形する
export function splitMeanings(raw: string): string[] {
  const out: string[] = [];
  for (const part of raw.split(' / ')) {
    const s = part
      .replace(/《\+[^》]*》/g, '') // 《+名+from+名》のような文型注記は省く
      .replace(/[『』]/g, '')
      .trim();
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

// 辞書で単語を完全一致で引く(大文字小文字は区別しない)。無ければ null
export async function lookup(word: string): Promise<DictEntry | null> {
  const q = normalizeTerm(word).toLowerCase();
  if (!/^[a-z]/.test(q)) return null;
  const entries = await load(q[0]);
  return entries.find((e) => e[0].toLowerCase() === q) ?? null;
}
