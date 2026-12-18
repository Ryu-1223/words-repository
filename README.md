# マイ単語帳

授業や自習で出会った知らない英単語・熟語・表現を集めて覚える、高校受験・大学受験向けの単語帳アプリ(PWA)。

## 機能

- 単語の追加: 入力に応じて未登録の単語候補を表示し、選ぶと日本語の意味の候補から覚えたい意味を選べる。登録済みの単語を入力すると警告を出して二重登録を防ぐ。辞書に無い熟語などは手入力で登録できる。
- 単語ごとの情報: 意味、発音記号、カタカナ読み(目安)、読み上げ音声、例文、スペルや意味が似ている登録済み単語。
- カード学習: 10枚で一区切り。表(英語と発音記号)を見て意味を考え、タップで裏(意味と例文)を確認。合っていたら右、間違っていたら左へスワイプし、間違えたカードは山の一番後ろに回る。全カードが無くなるまで繰り返す。
- データ保存: Firebase (Firestore)。初回起動時に自動で匿名ログインし、任意で「ユーザー名で引き継ぐ」からユーザー名と4桁の数字を登録すると、別の端末でも「ユーザー名でログイン」で同じ単語帳を使える。ログイン時、そのブラウザで匿名のまま登録していた単語は確認のうえ統合する。Firebase 未設定の場合は端末内(localStorage)に保存する。

## 開発

```
npm install
npm run dev
```

## Firebase の設定

1. Firebase コンソールでプロジェクトを作成し、ウェブアプリを追加する。
2. Authentication で「匿名」と「メール/パスワード」のログインを有効にし、承認済みドメインにデプロイ先のドメイン(例: `xxx.vercel.app`)を追加する。ユーザー名は内部的に `ユーザー名@tangocho.local`、4桁の数字は `tango-` を前に付けたパスワードとして Firebase に登録される。
3. Firestore Database を作成し、ルールに `firestore.rules` の内容を設定する。
4. `.env.example` を参考に、`VITE_FIREBASE_*` の4つの値を `.env.local` と Vercel の環境変数に設定する。

## 辞書データ

`public/dict/*.json` は `scripts/build-dict.mjs` で以下のデータから生成している。

- 英和辞書: [EJDict-hand](https://github.com/kujirahand/EJDict) (CC0)
- 発音記号: [ipa-dict](https://github.com/open-dict-data/ipa-dict) (MIT)
- 単語の頻度順位: [FrequencyWords](https://github.com/hermitdave/FrequencyWords) (MIT、元データは OpenSubtitles)
- 例文: [WordNet](https://wordnet.princeton.edu/) (WordNet License)

カタカナ読みは発音記号から規則で自動生成した目安であり、登録時に修正できる。
