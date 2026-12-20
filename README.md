# マイ単語帳

授業や自習で出会った知らない英単語・熟語・表現を集めて覚える、高校受験・大学受験向けの単語帳アプリ(PWA)。

## 機能

- 単語の追加: 入力に応じて未登録の単語候補を表示し、選ぶと日本語の意味の候補から覚えたい意味を選べる。登録済みの単語を入力すると警告を出して二重登録を防ぐ。辞書に無い熟語などは手入力で登録できる。
- 単語ごとの情報: 意味、発音記号、カタカナ読み(目安)、読み上げ音声、例文と和訳、スペルや意味が似ている登録済み単語。
- 例文: Tatoeba の英日対訳から候補を選べる。無い場合や別の例文が欲しい場合は「AI で例文を作る」(Gemini)で、選んだ意味に合った例文と和訳を作れる。AI の例文は単語に保存し、作り直さない。
- カード学習: 10枚で一区切り。表(英語と発音記号)を見て意味を考え、タップで裏(意味と例文)を確認。合っていたら右、間違っていたら左へスワイプし、間違えたカードは山の一番後ろに回る。全カードが無くなるまで繰り返す。
- フォルダ: 単語をフォルダに分けられる(単語帳の絞り込み、追加時のフォルダ選択、学習の出題範囲)。作成・名前変更・削除は生徒も講師もできる。フォルダを削除しても単語は消えず未分類に移る。
- 旧単語帳の取り込み: 講師は生徒の単語帳の「旧単語帳から取り込む」から、旧アプリ「専用単語帳」(認証なしの Firestore、トップレベルの `vocab` / `folders`)の単語とフォルダを、旧 Firebase のプロジェクト ID を入力して取り込める。プレビューで件数を確かめてから書き込む。登録済みの単語は飛ばす。意味は品詞を《名》などの略記で付け、旧レベル 0/1/2/3 は新しい理解度 0/1/3/5 に置き換える。変換は `src/legacy.ts`。
- 理解度: 単語ごとにレベル0〜7(未習得/学習中/定着中/ほぼ定着/定着)を持つ。間隔反復(ライトナー方式)で、表のまま右スワイプ(即答)は+2、裏を見てから正解は+1、途中で間違えた単語は半分に下げる(最低1)。レベルごとの復習間隔は 0/1/2/4/7/15/30/60 日で、期限を過ぎると間隔1つ分ごとにレベルが1下がる(忘却)。出題は期限が来た単語・理解度の低い単語を優先する。計算は `src/srs.ts`。生徒・講師の単語帳に表示する。
- データ保存: Firebase (Firestore)。初回起動時に自動で匿名ログインし、任意で「ユーザー名で引き継ぐ」からユーザー名と4桁の数字を登録すると、別の端末でも「ユーザー名でログイン」で同じ単語帳を使える。ログイン時、そのブラウザで匿名のまま登録していた単語は確認のうえ統合する。Firebase 未設定の場合は端末内(localStorage)に保存する。
- 講師と生徒: 講師(個別指導・家庭教師のアルバイト講師)は「アカウント」→「講師（先生）の方はこちら」からユーザー名と8文字以上のパスワードで登録する。講師は7日間有効の招待コードを発行し、生徒がそれを入力すると担当関係ができる。講師は複数の生徒を担当でき、担当生徒の単語帳を見たり単語を追加したりできる。単語には追加した人(講師/生徒)を記録し、講師画面で区別して表示する。生徒は講師が追加した単語も含めて削除できる。本名などの個人情報は扱わない(ユーザー名・表示名はニックネームでよい)。

## 開発

```
npm install
npm run dev
```

## Firebase の設定

1. Firebase コンソールでプロジェクトを作成し、ウェブアプリを追加する。
2. Authentication で「匿名」と「メール/パスワード」のログインを有効にし、承認済みドメインにデプロイ先のドメイン(例: `xxx.vercel.app`)を追加する。ユーザー名は内部的に `ユーザー名@tangocho.local`、4桁の数字は `tango-` を前に付けたパスワードとして Firebase に登録される。
3. Firestore Database を作成し、ルールに `firestore.rules` の内容を設定する。単語帳は本人と担当講師だけが読み書きできる。講師のアカウントは内部的に `ユーザー名@t.tangocho.local` で登録される。
4. `.env.example` を参考に、`VITE_FIREBASE_*` の4つの値を `.env.local` と Vercel の環境変数に設定する。

## AI 例文の設定 (Vercel の環境変数)

`api/example.ts` (Vercel のサーバーレス関数) が Gemini API を呼ぶ。Firebase の ID トークンを検証し、1人あたり・全体の1日の回数上限を Firestore (`aiUsage`) で数え、生成した例文を `aiExamples` に保存して同じ単語・意味では再利用する。

- `GEMINI_API_KEY` (必須): Google AI Studio で発行した API キー
- `FIREBASE_SERVICE_ACCOUNT` (必須): Firebase のサービスアカウント鍵(JSON をそのまま貼る)
- `GEMINI_MODEL` (任意): 既定 `gemini-3.5-flash-lite`
- `AI_DAILY_LIMIT_PER_USER` / `AI_DAILY_LIMIT_TOTAL` (任意): 既定 20 / 300

設定状況は `GET /api/example` で確認できる(キーの値は返さない)。

## テスト

```
npm test
```

Firestore ルールのテストは Firebase エミュレータ(auth 9099 / firestore 8080)を起動して実行する。

```
npx firebase-tools emulators:start --only auth,firestore --project demo-tangocho
npx tsx --test tests/rules.emulator.ts
```

アプリをエミュレータにつなぐ場合は `VITE_USE_EMULATOR=1` を付けてビルド・起動する。

## 辞書データ

`public/dict/*.json` は `scripts/build-dict.mjs` で以下のデータから生成している。

- 英和辞書: [EJDict-hand](https://github.com/kujirahand/EJDict) (CC0)
- 発音記号: [ipa-dict](https://github.com/open-dict-data/ipa-dict) (MIT)
- 単語の頻度順位: [FrequencyWords](https://github.com/hermitdave/FrequencyWords) (MIT、元データは OpenSubtitles)
- 例文: [Tatoeba](https://tatoeba.org/) (CC BY 2.0 FR) の英日対訳、[WordNet](https://wordnet.princeton.edu/) (WordNet License)

カタカナ読みは発音記号から規則で自動生成した目安であり、登録時に修正できる。

各データのライセンス全文は [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) にまとめてあり、アプリの単語一覧の下「クレジットとライセンスを見る」からも見られる。この2つは `scripts/build-notices.mjs` で配布元のライセンスファイルから生成する。
