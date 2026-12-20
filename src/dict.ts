import type { DictEntry, ExamplePair } from './types';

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
  const w = word.trim().toLowerCase().replace(/\s+/g, ' ');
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

// 入力途中の文字列から候補を返す(よく使われる単語を優先)
export async function suggest(input: string, exclude: Set<string>, limit = 8): Promise<DictEntry[]> {
  const q = input.trim().toLowerCase();
  if (!/^[a-z]/.test(q)) return [];
  const entries = await load(q[0]);
  const hit = entries.filter((e) => e[0].toLowerCase().startsWith(q) && !exclude.has(e[0].toLowerCase()));
  hit.sort((a, b) => {
    // 完全一致を最優先、次に頻度順位(0 は順位不明なので最後)、最後に短い順
    const ea = a[0].toLowerCase() === q ? 0 : 1;
    const eb = b[0].toLowerCase() === q ? 0 : 1;
    if (ea !== eb) return ea - eb;
    const ra = a[5] || 1e9;
    const rb = b[5] || 1e9;
    return ra - rb || a[0].length - b[0].length;
  });
  return hit.slice(0, limit);
}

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
  const q = word.trim().toLowerCase();
  if (!/^[a-z]/.test(q)) return null;
  const entries = await load(q[0]);
  return entries.find((e) => e[0].toLowerCase() === q) ?? null;
}
