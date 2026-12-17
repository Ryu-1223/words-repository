import type { Word } from './types';

// レーベンシュタイン距離(スペルの近さ)
function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

// 意味の文字列を比較用の語句に分解する(品詞ラベルや括弧、助詞を取り除く)
function meaningTerms(w: Word): Set<string> {
  const terms = new Set<string>();
  for (const m of w.meanings) {
    const cleaned = m.replace(/《[^》]*》|\([^)]*\)|（[^）]*）|〈[^〉]*〉|[『』…]/g, '');
    for (const t of cleaned.split(/[,、;；/・]/)) {
      const s = t.trim().replace(/^[をにがとでへ]/, '');
      if (s.length >= 2) terms.add(s);
    }
  }
  return terms;
}

export interface Similar {
  word: Word;
  reason: 'スペル' | '意味';
}

// 登録済み単語の中から、スペルか意味が似ているものを探す
export function findSimilar(target: Word, all: Word[], limit = 5): Similar[] {
  const out: Similar[] = [];
  const a = target.word.toLowerCase();
  const ta = meaningTerms(target);
  for (const w of all) {
    if (w.id === target.id) continue;
    const b = w.word.toLowerCase();
    // 長い単語ほど許容する違いを大きくする (4文字までは1文字違い、8文字以上は2文字違い)
    const tolerance = Math.max(1, Math.floor(Math.min(a.length, b.length) / 4));
    if (Math.abs(a.length - b.length) <= tolerance && editDistance(a, b) <= tolerance) {
      out.push({ word: w, reason: 'スペル' });
      continue;
    }
    const tb = meaningTerms(w);
    if ([...ta].some((t) => tb.has(t))) out.push({ word: w, reason: '意味' });
  }
  return out.slice(0, limit);
}
