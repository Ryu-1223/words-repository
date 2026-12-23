// 辞書データ生成スクリプト
// 使い方: node scripts/build-dict.mjs <元データのディレクトリ>
//
// 元データ(いずれも再配布可能なライセンス)を1つのディレクトリに置いておく:
//   ej_a.txt ... ej_z.txt : EJDict-hand (CC0)      https://github.com/kujirahand/EJDict  の src/*.txt
//   ipa.txt               : ipa-dict en_US (MIT)   https://github.com/open-dict-data/ipa-dict
//   freq.txt              : FrequencyWords en_50k (MIT, 元データ OpenSubtitles) https://github.com/hermitdave/FrequencyWords
//   wn/package/dict/      : WordNet 3.x (WordNet License) npm パッケージ wordnet-db を展開したもの
//   tatoeba/pairs.tsv     : Tatoeba (CC BY 2.0 FR) の英日対訳。1行 = "英文<TAB>和文"
//                           https://downloads.tatoeba.org/exports/ の eng/jpn の文と links から作る
//   jwn/wn-data-jpn.tab   : 日本語 WordNet (NICT, Japanese WordNet License) の Open Multilingual Wordnet 版
//                           https://github.com/omwn/omw-data の wns/jpn/wn-data-jpn.tab (無い場合は熟語の補完を省く)
//   jwn/index.verb, index.adv, index.adj : WordNet 3.0 (WordNet License) の索引。日本語 WordNet が 3.0 の番号を使うため
//                           wordnet-db(3.1)とは別に置く。nltk_data の corpora/wordnet.zip に入っている
// リポジトリ内のデータ:
//   data/phrases-core.tsv : 大学受験までの定番熟語・レベル・意味(このアプリのために作成)。辞書の熟語より優先する
//   data/phrases-examples.tsv : Tatoeba に合う例文が無い定番熟語の例文と和訳(このアプリのために作成)
//
// 出力: public/dict/<頭文字>.json
//   各要素 = [単語, 意味(" / "区切り), 発音記号, カタカナ読み, 例文(WordNet・英文のみ), 頻度順位(0=不明), 熟語のレベル(定番熟語のみ。1〜3)]
// 出力: public/ex/<小文字の頭2文字>.json  (Tatoeba の例文)
//   { 単語(小文字): [[英文, 和文], ...最大3件] }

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

// ---------- 熟語 ----------
// EJDict には「give up」「look forward to」のような句動詞・成句の見出しがほとんど無いため、
//   1. data/phrases-core.tsv の定番熟語(意味つき)
//   2. WordNet の複数語の見出し(動詞・副詞・形容詞)に、日本語 WordNet の訳語を付けたもの
// を足す。2 は Tatoeba の英文に1回以上出てくるもの(よく使われるもの)だけ残す(後で判定)
const ownIpa = (phrase) => {
  const parts = phrase.toLowerCase().split(' ').map((t) => ipa.get(t));
  return parts.every(Boolean) ? parts.join(' ') : '';
};
const ownKana = (phrase) => {
  const parts = phrase.toLowerCase().split(' ').map((t) => ipa.get(t));
  return parts.every(Boolean) ? parts.map(toKana).join(' ') : '';
};
const phraseEntry = (phrase, meaning) => {
  const p = ownIpa(phrase);
  return [phrase, meaning, p, p ? ownKana(phrase) : '', example.get(phrase.toLowerCase()) ?? '', 0];
};
const addEntry = (entry) => {
  const key = entry[0][0].toLowerCase();
  if (!buckets.has(key)) buckets.set(key, []);
  buckets.get(key).push(entry);
  total++;
};
const existing = new Set();
for (const entries of buckets.values()) for (const e of entries) existing.add(e[0].toLowerCase());

// 1. 定番熟語(既にある見出しは意味を置き換える)
const coreRank = new Map(); // 熟語(小文字) → 候補の順位
const coreLevel = new Map(); // 熟語(小文字) → レベル(1 = basic, 2 = standard, 3 = advanced)
const LEVEL = { basic: 1, standard: 2, advanced: 3 };
// レベルごとの順位の始まり。basic はよく使う単語と同じくらい上に、advanced は少し下に出す
const LEVEL_RANK = { 1: 1500, 2: 4000, 3: 9000 };
const coreLines = fs
  .readFileSync(path.resolve('data/phrases-core.tsv'), 'utf8')
  .split('\n')
  .filter((l) => l.trim() && !l.startsWith('#'));
for (const line of coreLines) {
  const [phrase, levelName, meaning] = line.split('\t').map((x) => x.trim());
  const level = LEVEL[levelName];
  if (!phrase || !meaning || !level) throw new Error(`phrases-core.tsv の書式が違う: ${line}`);
  const lower = phrase.toLowerCase();
  if (coreRank.has(lower)) continue;
  coreRank.set(lower, LEVEL_RANK[level]++);
  coreLevel.set(lower, level);
  const entries = buckets.get(lower[0]) ?? [];
  const i = entries.findIndex((e) => e[0].toLowerCase() === lower);
  if (i >= 0) {
    entries[i][1] = meaning;
    entries[i][6] = level;
  } else {
    const e = phraseEntry(phrase, meaning);
    e[6] = level;
    addEntry(e);
  }
  existing.add(lower);
}

// 2. WordNet の複数語の見出し + 日本語 WordNet
const wnPhrases = new Set(); // 後で Tatoeba に出てくるかで絞る
const jwnFile = path.join(SRC, 'jwn/wn-data-jpn.tab');
if (fs.existsSync(jwnFile)) {
  const jpn = new Map(); // "08桁-品詞" → 日本語の見出し
  for (const line of fs.readFileSync(jwnFile, 'utf8').split('\n')) {
    const [id, kind, lemma] = line.split('\t');
    if (kind !== 'jpn:lemma' || !lemma) continue;
    if (!jpn.has(id)) jpn.set(id, []);
    jpn.get(id).push(lemma.trim().replace(/_/g, ' '));
  }
  const TAG = { verb: ['v', '《動》'], adv: ['r', '《副》'], adj: ['a', '《形》'] };
  for (const [pos, [p, tag]] of Object.entries(TAG)) {
    for (const line of fs.readFileSync(path.join(SRC, 'jwn', `index.${pos}`), 'utf8').split('\n')) {
      if (!line || line.startsWith(' ')) continue;
      const f = line.trim().split(' ');
      const lemma = f[0];
      if (!lemma.includes('_') || !/^[a-z]+(?:_[a-z]+)+$/.test(lemma)) continue;
      const phrase = lemma.replace(/_/g, ' ');
      if (existing.has(phrase)) continue;
      const synsetCount = Number(f[2]);
      const offsets = f.slice(-synsetCount);
      // 意味の順(よく使う順)に最大4つの語義、それぞれ訳語を最大3つ
      const seen = new Set();
      const senses = [];
      for (const off of offsets) {
        const words = (jpn.get(`${off}-${p}`) ?? []).filter((w) => !seen.has(w)).slice(0, 3);
        words.forEach((w) => seen.add(w));
        // 日本語 WordNet の「公開+する」のような活用の印は取り除く
        if (words.length) senses.push(tag + words.map((w) => w.replace(/\+/g, '')).join(','));
        if (senses.length >= 4) break;
      }
      if (!senses.length) continue;
      addEntry(phraseEntry(phrase, senses.join(' / ')));
      existing.add(phrase);
      wnPhrases.add(phrase);
    }
  }
  console.log(`WordNet の熟語候補: ${wnPhrases.size}`);
} else {
  console.log('jwn/wn-data-jpn.tab が無いため WordNet の熟語は足さない');
}

// ---------- Tatoeba の英日対訳例文 ----------
// 見出し語ごとに「短く、他に難しい単語を含まない」例文を最大3件選ぶ
const MAX_EXAMPLES = 3;
const pairsFile = path.join(SRC, 'tatoeba/pairs.tsv');
const tatoeba = new Map(); // 単語(小文字) → [[英文, 和文], ...]
if (fs.existsSync(pairsFile)) {
  const tokenize = (t) => t.toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g) ?? [];
  // 文ごとの難しさ = 含まれる単語のうち最も頻度順位が低い(=難しい)ものの順位
  const pairs = [];
  const byToken = new Map(); // 単語 → その単語を含む文の番号
  for (const line of fs.readFileSync(pairsFile, 'utf8').split('\n')) {
    const [en, ja] = line.split('\t');
    if (!en || !ja) continue;
    const toks = tokenize(en);
    // 短すぎ・長すぎる文は除く
    if (toks.length < 4 || toks.length > 12 || en.length > 90) continue;
    const idx = pairs.length;
    pairs.push({ en, ja, toks, len: toks.length });
    for (const t of new Set(toks)) {
      if (!byToken.has(t)) byToken.set(t, []);
      byToken.get(t).push(idx);
    }
  }
  const difficulty = (pair, skip) =>
    Math.max(0, ...pair.toks.filter((t) => !skip.has(t)).map((t) => rank.get(t) ?? 60000));
  // 熟語でよく使う動詞の不規則変化
  const IRREGULAR = {
    be: ['am', 'is', 'are', 'was', 'were', 'been', 'being'], have: ['has', 'had', 'having'], do: ['does', 'did', 'done', 'doing'],
    go: ['goes', 'went', 'gone', 'going'], get: ['gets', 'got', 'gotten', 'getting'], give: ['gives', 'gave', 'given', 'giving'],
    take: ['takes', 'took', 'taken', 'taking'], make: ['makes', 'made', 'making'], come: ['comes', 'came', 'coming'],
    put: ['puts', 'putting'], run: ['runs', 'ran', 'running'], set: ['sets', 'setting'], bring: ['brings', 'brought', 'bringing'],
    keep: ['keeps', 'kept', 'keeping'], hold: ['holds', 'held', 'holding'], break: ['breaks', 'broke', 'broken', 'breaking'],
    find: ['finds', 'found', 'finding'], think: ['thinks', 'thought', 'thinking'], catch: ['catches', 'caught', 'catching'],
    fall: ['falls', 'fell', 'fallen', 'falling'], stand: ['stands', 'stood', 'standing'], see: ['sees', 'saw', 'seen', 'seeing'],
    hear: ['hears', 'heard', 'hearing'], pay: ['pays', 'paid', 'paying'], say: ['says', 'said', 'saying'], tell: ['tells', 'told', 'telling'],
    leave: ['leaves', 'left', 'leaving'], let: ['lets', 'letting'], cut: ['cuts', 'cutting'], grow: ['grows', 'grew', 'grown', 'growing'],
    show: ['shows', 'showed', 'shown', 'showing'], throw: ['throws', 'threw', 'thrown', 'throwing'], die: ['dies', 'died', 'dying'],
    lie: ['lies', 'lay', 'lain', 'lying'], write: ['writes', 'wrote', 'written', 'writing'], hand: ['hands', 'handed', 'handing'],
    feel: ['feels', 'felt', 'feeling'], deal: ['deals', 'dealt', 'dealing'], mean: ['means', 'meant', 'meaning'],
  };
  // 規則変化だけを考えた活用形 (短い単語は誤一致が多いので原形のみ)
  const forms = (w) => {
    if (Object.hasOwn(IRREGULAR, w)) return [w, ...IRREGULAR[w]];
    if (w.length < 4) return [w];
    const f = [w, w + 's', w + 'es', w + 'ed', w + 'd', w + 'ing', w + w.at(-1) + 'ed', w + w.at(-1) + 'ing'];
    if (w.endsWith('y')) f.push(w.slice(0, -1) + 'ies', w.slice(0, -1) + 'ied');
    if (w.endsWith('e')) f.push(w.slice(0, -1) + 'ing');
    return f;
  };
  var phraseCount = new Map(); // 熟語 → Tatoeba の英文に出てくる回数
  const allWords = new Set();
  for (const entries of buckets.values()) for (const e of entries) allWords.add(e[0].toLowerCase());
  // 熟語の one's / oneself / A / B は、実際の文ではいろいろな語に置き換わる
  const SLOT = {
    "one's": "(?:my|your|his|her|its|our|their|one's|[a-z]+'s)",
    oneself: '(?:myself|yourself|himself|herself|itself|ourselves|yourselves|themselves|oneself)',
    a: "(?:[a-z']+ ){0,2}[a-z']+",
    b: "(?:[a-z']+ ){0,2}[a-z']+",
  };
  SLOT['...'] = "(?:[a-z']+ ){0,3}[a-z']+";
  SLOT.doing = '[a-z]+ing';
  SLOT.do = "[a-z']+";
  const placeholder = (w, x, i, parts) => {
    if (x === "one's" || x === 'oneself' || x === '...' || x === 'doing') return true;
    if ((x === 'a' || x === 'b') && slotted.has(w)) return i > 0;
    // 「ask A to do」「make A do」の do は動詞の原形が入る空欄
    if (x === 'do') return i > 0 && (parts[i - 1] === 'to' || slotted.has(w));
    return false;
  };
  const slotted = new Set(); // A / B を含む熟語(辞書の見出しは大文字のまま)
  for (const entries of buckets.values()) for (const e of entries) if (/ [AB](?: |$)/.test(e[0])) slotted.add(e[0].toLowerCase());
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const w of allWords) {
    const parts = w.split(/\s+/);
    if (!parts.every((x) => /^[a-z]+(?:'[a-z]+)?$/.test(x) || x === '...')) continue;
    let cand;
    let skip;
    if (parts.length === 1) {
      const fs_ = forms(w);
      skip = new Set(fs_);
      cand = [...new Set(fs_.flatMap((f) => byToken.get(f) ?? []))];
    } else {
      // 熟語: 最後の語以外は原形のまま連続して現れる文を探す(最初の語は活用を許す)
      const first = forms(parts[0]);
      const rest = parts
        .slice(1)
        .map((x, i) => (placeholder(w, x, i + 1, parts) ? SLOT[x] : esc(x)))
        .join(' ');
      skip = new Set([...first, ...parts]);
      const re = new RegExp(`\\b(?:${first.join('|')}) ${rest}\\b`, 'i');
      cand = [...new Set(first.flatMap((f) => byToken.get(f) ?? []))].filter((i) => re.test(pairs[i].en));
    }
    if (parts.length > 1) phraseCount.set(w, cand.length);
    if (!cand.length) continue;
    const best = cand
      .map((i) => ({ p: pairs[i], d: difficulty(pairs[i], skip) }))
      .sort((a, b) => a.d - b.d || a.p.len - b.p.len)
      .slice(0, MAX_EXAMPLES)
      .map(({ p }) => [p.en, p.ja]);
    tatoeba.set(w, best);
  }
  // Tatoeba に合う例文が無い・意味がずれている定番熟語は、このアプリで作った例文を使う(3つ目の要素 'a' で出どころを示す)
  const ownFile = path.resolve('data/phrases-examples.tsv');
  let own = 0;
  if (fs.existsSync(ownFile)) {
    for (const line of fs.readFileSync(ownFile, 'utf8').split('\n')) {
      if (!line.trim() || line.startsWith('#')) continue;
      const [phrase, en, ja] = line.split('\t').map((x) => x.trim());
      const lower = phrase.toLowerCase();
      if (!en || !ja) continue;
      tatoeba.set(lower, [[en, ja, 'a']]);
      own++;
    }
  }
  const noExample = [...coreRank.keys()].filter((w) => !tatoeba.has(w));
  console.log(`定番熟語の例文: アプリで作成 ${own} / 例文なし ${noExample.length}`);
  fs.writeFileSync(path.join(SRC, 'no-example.txt'), noExample.join('\n'));
  // 頭2文字ごとにファイルを分ける(必要な分だけ読み込むため)
  const EX_OUT = path.resolve('public/ex');
  fs.rmSync(EX_OUT, { recursive: true, force: true });
  fs.mkdirSync(EX_OUT, { recursive: true });
  const groups = new Map();
  for (const [w, ex] of tatoeba) {
    const key = w.slice(0, 2).replace(/[^a-z]/g, '_');
    if (!groups.has(key)) groups.set(key, {});
    groups.get(key)[w] = ex;
  }
  for (const [key, obj] of groups) fs.writeFileSync(path.join(EX_OUT, `${key}.json`), JSON.stringify(obj));
  console.log(`Tatoeba 例文: ${tatoeba.size} 語 / ${groups.size} ファイル`);
} else {
  console.log('tatoeba/pairs.tsv が無いため Tatoeba 例文は出力しない');
}

// ---------- 熟語の並び順(候補の出る順) ----------
//   定番熟語: 2000 + 並び順(よく使う単語と同じくらい上に出す)
//   その他の熟語: Tatoeba に出てくる回数が多い順に 25000 から。WordNet の熟語で1回も出てこないものは除く
{
  const counts = typeof phraseCount === 'undefined' ? new Map() : phraseCount;
  const others = [...counts.entries()].filter(([w, n]) => n > 0 && !coreRank.has(w)).sort((a, b) => b[1] - a[1]);
  const otherRank = new Map(others.map(([w], i) => [w, 25000 + i]));
  let dropped = 0;
  for (const [key, entries] of buckets) {
    const kept = entries.filter((e) => {
      const lower = e[0].toLowerCase();
      if (!lower.includes(' ')) return true;
      if (coreRank.has(lower)) e[5] = coreRank.get(lower);
      // 大文字で始まる見出し(「A level」「Academy Award」などの固有名詞)は、文中の偶然の一致で数えてしまうので順位を付けない
      else if (otherRank.has(lower) && !/^[A-Z]/.test(e[0])) e[5] = otherRank.get(lower);
      if (wnPhrases.has(lower) && !(counts.get(lower) > 0)) {
        dropped++;
        return false;
      }
      return true;
    });
    buckets.set(key, kept);
  }
  console.log(`熟語: 定番 ${coreRank.size} / Tatoeba に出る熟語 ${others.length} / 使われない WordNet の熟語を除外 ${dropped}`);
}

for (const [key, entries] of buckets) {
  // 大文字小文字違いの重複(例: May / may)は両方残すが、完全一致の重複は除く
  const seen = new Set();
  const uniq = entries.filter((e) => (seen.has(e[0]) ? false : seen.add(e[0])));
  fs.writeFileSync(path.join(OUT, `${key}.json`), JSON.stringify(uniq));
}
console.log(`辞書を出力: ${total} 語 → ${OUT}`);

// ---------- 熟語の索引 ----------
// 「spite」と打ったときに「in spite of」も出せるよう、よく使う熟語(定番 + Tatoeba に出るもの)の一覧を別に出す
// 各要素 = [熟語, 頻度順位]
{
  const list = [];
  for (const entries of buckets.values())
    for (const e of entries) if (e[0].includes(' ') && e[5] > 0) list.push([e[0], e[5]]);
  list.sort((a, b) => a[1] - b[1]);
  fs.writeFileSync(path.join(OUT, 'phrases.json'), JSON.stringify(list));
  console.log(`熟語の索引: ${list.length} 件`);
}

// 動作確認用にいくつか表示
for (const w of ['abandon', 'think', 'beautiful', 'question', 'computer', 'world', 'through', 'usually', 'campus', 'sorry', 'look forward to', 'vague', 'give up', 'in spite of', 'carry out']) {
  const p = ipa.get(w);
  console.log(w, p, p && toKana(p), '|', example.get(w), '|', JSON.stringify(tatoeba.get(w)?.slice(0, 2)));
}
