// 辞書データ生成スクリプト
// 使い方: node scripts/build-dict.mjs <元データのディレクトリ>
//
// 元データ(いずれも再配布可能なライセンス)を1つのディレクトリに置いておく:
//   ej_a.txt ... ej_z.txt : EJDict-hand (CC0)      https://github.com/kujirahand/EJDict  の src/*.txt
//   ipa.txt               : ipa-dict en_US (MIT)   https://github.com/open-dict-data/ipa-dict
//   freq.txt              : FrequencyWords en_50k (MIT, 元データ OpenSubtitles) https://github.com/hermitdave/FrequencyWords
//   wn/package/dict/      : WordNet 3.x (WordNet License) npm パッケージ wordnet-db を展開したもの
//
// 出力: public/dict/<頭文字>.json
//   各要素 = [単語, 意味(" / "区切り), 発音記号, カタカナ読み, 例文, 頻度順位(0=不明)]

import fs from 'node:fs';
import path from 'node:path';

const SRC = process.argv[2];
if (!SRC) {
  console.error('元データのディレクトリを引数で指定すること');
  process.exit(1);
}
const OUT = path.resolve('public/dict');
fs.mkdirSync(OUT, { recursive: true });

// ---------- 頻度順位 ----------
const rank = new Map();
fs.readFileSync(path.join(SRC, 'freq.txt'), 'utf8')
  .split('\n')
  .forEach((line, i) => {
    const w = line.split(' ')[0];
    if (w && !rank.has(w)) rank.set(w, i + 1);
  });

// ---------- 発音記号 ----------
const ipa = new Map();
for (const line of fs.readFileSync(path.join(SRC, 'ipa.txt'), 'utf8').split('\n')) {
  const [w, p] = line.split('\t');
  if (!w || !p) continue;
  // 複数の発音がある場合は先頭のみ採用し、ɫ は一般的な l に直す
  const first = p.split(',')[0].trim().replace(/^\/|\/$/g, '').replace(/ɫ/g, 'l');
  ipa.set(w.toLowerCase(), first);
}

// ---------- 発音記号 → カタカナ(目安) ----------
// 母音: [発音記号, 段(a/i/u/e/o), 後ろに付ける文字]。長いものから順に照合する
const VOWELS = [
  ['aɪ', 'a', 'イ'], ['aʊ', 'a', 'ウ'], ['eɪ', 'e', 'イ'], ['oʊ', 'o', 'ウ'], ['ɔɪ', 'o', 'イ'],
  ['ɑɹ', 'a', 'ー'], ['ɔɹ', 'o', 'ー'], ['ɪɹ', 'i', 'ア'], ['ɛɹ', 'e', 'ア'], ['ʊɹ', 'u', 'ア'],
  ['ɝ', 'a', 'ー'], ['ɚ', 'a', 'ー'],
  ['i', 'i', 'ー'], ['ɪ', 'i', ''], ['u', 'u', 'ー'], ['ʊ', 'u', ''],
  ['ɛ', 'e', ''], ['e', 'e', ''], ['æ', 'a', ''], ['ɑ', 'a', ''], ['a', 'a', ''],
  ['ɔ', 'o', 'ー'], ['o', 'o', ''], ['ʌ', 'a', ''], ['ə', 'a', ''],
];
// 子音: [発音記号, ア段〜オ段のカナ, 後ろに母音が無いときのカナ]
const CONS = [
  ['tʃ', ['チャ', 'チ', 'チュ', 'チェ', 'チョ'], 'チ'],
  ['dʒ', ['ジャ', 'ジ', 'ジュ', 'ジェ', 'ジョ'], 'ジ'],
  ['ʃ', ['シャ', 'シ', 'シュ', 'シェ', 'ショ'], 'シュ'],
  ['ʒ', ['ジャ', 'ジ', 'ジュ', 'ジェ', 'ジョ'], 'ジュ'],
  ['k', ['カ', 'キ', 'ク', 'ケ', 'コ'], 'ク'],
  ['g', ['ガ', 'ギ', 'グ', 'ゲ', 'ゴ'], 'グ'],
  ['ɡ', ['ガ', 'ギ', 'グ', 'ゲ', 'ゴ'], 'グ'],
  ['s', ['サ', 'シ', 'ス', 'セ', 'ソ'], 'ス'],
  ['z', ['ザ', 'ジ', 'ズ', 'ゼ', 'ゾ'], 'ズ'],
  ['θ', ['サ', 'シ', 'ス', 'セ', 'ソ'], 'ス'],
  ['ð', ['ザ', 'ジ', 'ズ', 'ゼ', 'ゾ'], 'ズ'],
  ['t', ['タ', 'ティ', 'トゥ', 'テ', 'ト'], 'ト'],
  ['d', ['ダ', 'ディ', 'ドゥ', 'デ', 'ド'], 'ド'],
  ['n', ['ナ', 'ニ', 'ヌ', 'ネ', 'ノ'], 'ン'],
  ['h', ['ハ', 'ヒ', 'フ', 'ヘ', 'ホ'], 'フ'],
  ['b', ['バ', 'ビ', 'ブ', 'ベ', 'ボ'], 'ブ'],
  ['p', ['パ', 'ピ', 'プ', 'ペ', 'ポ'], 'プ'],
  ['m', ['マ', 'ミ', 'ム', 'メ', 'モ'], 'ム'],
  ['j', ['ヤ', 'イ', 'ユ', 'イェ', 'ヨ'], 'イ'],
  ['ɹ', ['ラ', 'リ', 'ル', 'レ', 'ロ'], 'ル'],
  ['l', ['ラ', 'リ', 'ル', 'レ', 'ロ'], 'ル'],
  ['w', ['ワ', 'ウィ', 'ウ', 'ウェ', 'ウォ'], 'ウ'],
  ['f', ['ファ', 'フィ', 'フ', 'フェ', 'フォ'], 'フ'],
  ['v', ['ヴァ', 'ヴィ', 'ヴ', 'ヴェ', 'ヴォ'], 'ヴ'],
  ['ŋ', ['ンガ', 'ンギ', 'ング', 'ンゲ', 'ンゴ'], 'ング'],
];
const ROW = { a: 0, i: 1, u: 2, e: 3, o: 4 };
// 子音 + j + 母音 (キュー等) 用の拗音。イ段のカナ + 小さいャュョ
const YOON = { a: 'ャ', u: 'ュ', o: 'ョ', e: 'ェ', i: '' };

function tokenize(s) {
  // 強勢記号などを除去して音素列にする
  s = s.replace(/[ˈˌ.ː\s]/g, '');
  const tokens = [];
  let i = 0;
  while (i < s.length) {
    const v = VOWELS.find((x) => s.startsWith(x[0], i));
    // 「ɑɹ」などは直後が母音なら r を次の音節の頭子音として扱う (例: sorry)
    if (v && v[0].length === 2 && v[0][1] === 'ɹ') {
      const next = s[i + 2];
      if (next && VOWELS.some((x) => x[0][0] === next)) {
        const single = VOWELS.find((x) => x[0] === s[i]);
        if (single) { tokens.push({ t: 'v', d: single }); i += 1; continue; }
      }
    }
    if (v) { tokens.push({ t: 'v', d: v }); i += v[0].length; continue; }
    const c = CONS.find((x) => s.startsWith(x[0], i));
    if (c) { tokens.push({ t: 'c', d: c }); i += c[0].length; continue; }
    i += 1; // 未対応の記号は読み飛ばす
  }
  return tokens;
}

function toKana(ipaStr) {
  const tk = tokenize(ipaStr);
  let out = '';
  for (let i = 0; i < tk.length; i++) {
    const cur = tk[i];
    if (cur.t === 'v') {
      // 単独の母音
      out += 'アイウエオ'[ROW[cur.d[1]]] + cur.d[2];
      continue;
    }
    const next = tk[i + 1];
    const next2 = tk[i + 2];
    const sym = cur.d[0];
    if (next && next.t === 'v') {
      // 子音 + 母音 (k/g + æ は キャ/ギャ と書くのが一般的)
      if (next.d[0] === 'æ' && /^[kgɡ]$/.test(sym)) out += sym === 'k' ? 'キャ' : 'ギャ';
      else out += cur.d[1][ROW[next.d[1]]] + next.d[2];
      i += 1;
    } else if (next && next.t === 'c' && next.d[0] === 'j' && next2 && next2.t === 'v' && sym !== 'j') {
      // 子音 + j + 母音 → 拗音
      out += cur.d[1][1] + YOON[next2.d[1]] + next2.d[2];
      i += 2;
    } else if (sym === 'ŋ' && next && next.t === 'c' && /^[kgɡ]$/.test(next.d[0])) {
      out += 'ン'; // think → スィンク ではなく シンク
    } else if (sym === 'm' && next && next.t === 'c' && /^[pbm]$/.test(next.d[0])) {
      out += 'ン'; // campus → キャンパス
    } else if (sym === 't' && next && next.t === 'c' && next.d[0] === 's') {
      out += 'ツ'; // ts → ツ
      i += 1;
    } else {
      out += cur.d[2];
    }
  }
  // 日本語で一般的な表記に寄せる
  return out
    .replace(/カ(?=[ャ])/g, 'キ')
    .replace(/ーー+/g, 'ー')
    .replace(/ンン/g, 'ン');
}

// ---------- WordNet の例文 ----------
// 各単語について「その単語を含む最も短い例文」を1つ選ぶ
const example = new Map();
for (const pos of ['noun', 'verb', 'adj', 'adv']) {
  const file = path.join(SRC, 'wn/package/dict', `data.${pos}`);
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line || line.startsWith(' ')) continue;
    const bar = line.indexOf('|');
    if (bar < 0) continue;
    const examples = [...line.slice(bar + 1).matchAll(/"([^"]+)"/g)].map((m) => m[1].trim());
    if (!examples.length) continue;
    const f = line.slice(0, bar).split(' ');
    const count = parseInt(f[3], 16);
    for (let k = 0; k < count; k++) {
      const w = f[4 + k * 2].replace(/_/g, ' ').replace(/\(.*\)$/, '').toLowerCase();
      // 活用形にも当たるように語幹で照合する
      const stem = w.length > 3 ? w.replace(/[ey]$/, '') : w;
      const re = new RegExp(`\\b${stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
      for (const ex of examples) {
        const words = ex.split(/\s+/).length;
        if (words < 4 || words > 14 || !re.test(ex)) continue;
        const prev = example.get(w);
        if (!prev || ex.length < prev.length) example.set(w, ex[0].toUpperCase() + ex.slice(1));
      }
    }
  }
}

// ---------- EJDict を読み込んで結合 ----------
const buckets = new Map(); // 頭文字 → エントリ配列
let total = 0;
for (const c of 'abcdefghijklmnopqrstuvwxyz') {
  const lines = fs.readFileSync(path.join(SRC, `ej_${c}.txt`), 'utf8').split('\n');
  for (const line of lines) {
    const tab = line.indexOf('\t');
    if (tab < 0) continue;
    const meaning = line.slice(tab + 1).trim();
    if (!meaning) continue;
    // 見出し語が "color,colour" のように複数ある場合はそれぞれ登録する
    for (const head of line.slice(0, tab).split(',')) {
      const word = head.trim();
      // 記号だけの見出しや1文字の見出しは候補として不要
      if (word.length < 2 || !/^[A-Za-z]/.test(word)) continue;
      const lower = word.toLowerCase();
      const p = ipa.get(lower) ?? '';
      const entry = [word, meaning, p, p ? toKana(p) : '', example.get(lower) ?? '', rank.get(lower) ?? 0];
      const key = lower[0];
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(entry);
      total++;
    }
  }
}

for (const [key, entries] of buckets) {
  // 大文字小文字違いの重複(例: May / may)は両方残すが、完全一致の重複は除く
  const seen = new Set();
  const uniq = entries.filter((e) => (seen.has(e[0]) ? false : seen.add(e[0])));
  fs.writeFileSync(path.join(OUT, `${key}.json`), JSON.stringify(uniq));
}
console.log(`辞書を出力: ${total} 語 → ${OUT}`);

// 動作確認用にいくつか表示
for (const w of ['abandon', 'think', 'beautiful', 'question', 'computer', 'world', 'through', 'usually', 'campus', 'sorry']) {
  const p = ipa.get(w);
  console.log(w, p, p && toKana(p), '|', example.get(w));
}
