// サードパーティのクレジット(THIRD_PARTY_NOTICES.md と src/creditsData.ts)を生成する。
// ライセンス文は手で書き写さず、配布元から取得したファイルをそのまま使う。
// 使い方: node scripts/build-notices.mjs <ライセンスファイルを置いたディレクトリ>
//   ipa-dict.txt       : https://raw.githubusercontent.com/open-dict-data/ipa-dict/master/LICENSE
//   FrequencyWords.txt : https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/LICENSE
//   wordnet-data.noun  : npm パッケージ wordnet-db 3.1.14 の dict/data.noun (冒頭29行が WordNet 3.1 のライセンス)
//   wordnet30-LICENSE.txt : WordNet 3.0 の LICENSE (nltk_data の corpora/wordnet.zip 内)
//   jwn-LICENSE.txt    : https://raw.githubusercontent.com/omwn/omw-data/main/wns/jpn/LICENSE (日本語 WordNet)
import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n/g, '\n').trimEnd();
// WordNet: data ファイル冒頭の "  1 本文  " 形式の行から行番号と行末の空白を取り除く
const wordnet = read('wordnet-data.noun')
  .split('\n')
  .slice(0, 29)
  .map((l) => l.replace(/^\s*\d+ /, '').trimEnd())
  .join('\n');

const items = [
  {
    name: 'EJDict-hand',
    use: '英和辞書(単語の意味・候補)',
    url: 'https://github.com/kujirahand/EJDict',
    license: 'CC0 1.0 Universal (パブリックドメイン)',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
  },
  {
    name: 'ipa-dict',
    use: '発音記号(en_US)',
    url: 'https://github.com/open-dict-data/ipa-dict',
    license: 'MIT License',
    licenseUrl: 'https://github.com/open-dict-data/ipa-dict/blob/master/LICENSE',
    text: read('ipa-dict.txt'),
  },
  {
    name: 'FrequencyWords',
    use: '単語の頻度順位(候補の並び順)。元データは OpenSubtitles (https://www.opensubtitles.org/)',
    url: 'https://github.com/hermitdave/FrequencyWords',
    license: 'MIT License',
    licenseUrl: 'https://github.com/hermitdave/FrequencyWords/blob/master/LICENSE',
    text: read('FrequencyWords.txt'),
  },
  {
    name: 'Tatoeba',
    use: '英日対訳の例文。例文は Tatoeba の投稿者による',
    url: 'https://tatoeba.org/',
    license: 'CC BY 2.0 FR (クリエイティブ・コモンズ 表示 2.0 フランス)',
    licenseUrl: 'https://creativecommons.org/licenses/by/2.0/fr/',
  },
  {
    name: 'WordNet 3.1',
    use: '英語の例文(辞書の例文)。npm パッケージ wordnet-db 経由で取得',
    url: 'https://wordnet.princeton.edu/',
    license: 'WordNet License',
    licenseUrl: 'https://wordnet.princeton.edu/license-and-commercial-use',
    text: wordnet,
  },
  {
    name: 'WordNet 3.0',
    use: '熟語の見出しと語義の並び(日本語 WordNet と対応させるための索引)',
    url: 'https://wordnet.princeton.edu/',
    license: 'WordNet License',
    licenseUrl: 'https://wordnet.princeton.edu/license-and-commercial-use',
    text: read('wordnet30-LICENSE.txt').split('\n').map((l) => l.trimEnd()).join('\n'),
  },
  {
    name: '日本語 WordNet',
    use: '熟語の意味(定番熟語以外の熟語の訳語)。Open Multilingual Wordnet 版を使用',
    url: 'https://github.com/omwn/omw-data/tree/main/wns/jpn',
    license: 'Japanese WordNet License (NICT)',
    licenseUrl: 'https://github.com/omwn/omw-data/blob/main/wns/jpn/LICENSE',
    text: read('jwn-LICENSE.txt').split('\n').map((l) => l.trimEnd()).join('\n'),
  },
  {
    name: 'Google Gemini API',
    use: '「AI で例文を作る」の例文生成。AI の例文には誤りが含まれることがある',
    url: 'https://ai.google.dev/',
    license: 'Gemini API 追加利用規約',
    licenseUrl: 'https://ai.google.dev/gemini-api/terms',
  },
];

// アプリ用データ
fs.writeFileSync(
  'src/creditsData.ts',
  '// scripts/build-notices.mjs で生成。手で編集しない\n' +
    'export interface CreditItem { name: string; use: string; url: string; license: string; licenseUrl: string; text?: string }\n' +
    `export const CREDITS: CreditItem[] = ${JSON.stringify(items, null, 2)};\n`,
);

// リポジトリ用の文書
let md = '# Third-Party Notices\n\nこのアプリは以下の外部データ・サービスを利用している。\n';
for (const it of items) {
  md += `\n## ${it.name}\n\n- 用途: ${it.use}\n- 配布元: ${it.url}\n- ライセンス: ${it.license} (${it.licenseUrl})\n`;
  if (it.text) md += `\n\`\`\`\n${it.text}\n\`\`\`\n`;
}
fs.writeFileSync('THIRD_PARTY_NOTICES.md', md);
console.log('generated', items.length, 'items');
