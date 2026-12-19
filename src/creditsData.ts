// scripts/build-notices.mjs で生成。手で編集しない
export interface CreditItem { name: string; use: string; url: string; license: string; licenseUrl: string; text?: string }
export const CREDITS: CreditItem[] = [
  {
    "name": "EJDict-hand",
    "use": "英和辞書(単語の意味・候補)",
    "url": "https://github.com/kujirahand/EJDict",
    "license": "CC0 1.0 Universal (パブリックドメイン)",
    "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/"
  },
  {
    "name": "ipa-dict",
    "use": "発音記号(en_US)",
    "url": "https://github.com/open-dict-data/ipa-dict",
    "license": "MIT License",
    "licenseUrl": "https://github.com/open-dict-data/ipa-dict/blob/master/LICENSE",
    "text": "The MIT License (MIT)\n\nCopyright (c) 2016 dohliam\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\nof this software and associated documentation files (the \"Software\"), to deal\nin the Software without restriction, including without limitation the rights\nto use, copy, modify, merge, publish, distribute, sublicense, and/or sell\ncopies of the Software, and to permit persons to whom the Software is\nfurnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all\ncopies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\nIMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,\nFITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE\nAUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER\nLIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,\nOUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE\nSOFTWARE."
  },
  {
    "name": "FrequencyWords",
    "use": "単語の頻度順位(候補の並び順)。元データは OpenSubtitles (https://www.opensubtitles.org/)",
    "url": "https://github.com/hermitdave/FrequencyWords",
    "license": "MIT License",
    "licenseUrl": "https://github.com/hermitdave/FrequencyWords/blob/master/LICENSE",
    "text": "MIT License\n\nCopyright (c) 2016 Hermit Dave\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\nof this software and associated documentation files (the \"Software\"), to deal\nin the Software without restriction, including without limitation the rights\nto use, copy, modify, merge, publish, distribute, sublicense, and/or sell\ncopies of the Software, and to permit persons to whom the Software is\nfurnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all\ncopies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\nIMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,\nFITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE\nAUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER\nLIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,\nOUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE\nSOFTWARE."
  },
  {
    "name": "Tatoeba",
    "use": "英日対訳の例文。例文は Tatoeba の投稿者による",
    "url": "https://tatoeba.org/",
    "license": "CC BY 2.0 FR (クリエイティブ・コモンズ 表示 2.0 フランス)",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0/fr/"
  },
  {
    "name": "WordNet 3.1",
    "use": "英語の例文(辞書の例文)。npm パッケージ wordnet-db 経由で取得",
    "url": "https://wordnet.princeton.edu/",
    "license": "WordNet License",
    "licenseUrl": "https://wordnet.princeton.edu/license-and-commercial-use",
    "text": "This software and database is being provided to you, the LICENSEE, by\nPrinceton University under the following license.  By obtaining, using\nand/or copying this software and database, you agree that you have\nread, understood, and will comply with these terms and conditions.:\n\nPermission to use, copy, modify and distribute this software and\ndatabase and its documentation for any purpose and without fee or\nroyalty is hereby granted, provided that you agree to comply with\nthe following copyright notice and statements, including the disclaimer,\nand that the same appear on ALL copies of the software, database and\ndocumentation, including modifications that you make for internal\nuse or for distribution.\n\nWordNet 3.1 Copyright 2011 by Princeton University.  All rights reserved.\n\nTHIS SOFTWARE AND DATABASE IS PROVIDED \"AS IS\" AND PRINCETON\nUNIVERSITY MAKES NO REPRESENTATIONS OR WARRANTIES, EXPRESS OR\nIMPLIED.  BY WAY OF EXAMPLE, BUT NOT LIMITATION, PRINCETON\nUNIVERSITY MAKES NO REPRESENTATIONS OR WARRANTIES OF MERCHANT-\nABILITY OR FITNESS FOR ANY PARTICULAR PURPOSE OR THAT THE USE\nOF THE LICENSED SOFTWARE, DATABASE OR DOCUMENTATION WILL NOT\nINFRINGE ANY THIRD PARTY PATENTS, COPYRIGHTS, TRADEMARKS OR\nOTHER RIGHTS.\n\nThe name of Princeton University or Princeton may not be used in\nadvertising or publicity pertaining to distribution of the software\nand/or database.  Title to copyright in this software, database and\nany associated documentation shall at all times remain with\nPrinceton University and LICENSEE agrees to preserve same."
  },
  {
    "name": "Google Gemini API",
    "use": "「AI で例文を作る」の例文生成。AI の例文には誤りが含まれることがある",
    "url": "https://ai.google.dev/",
    "license": "Gemini API 追加利用規約",
    "licenseUrl": "https://ai.google.dev/gemini-api/terms"
  }
];
