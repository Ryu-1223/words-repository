import { useEffect, useState } from 'react';
import { markUpdatesSeen, UPDATES } from './updates';

// 使い方ページ: 生徒向け・講師向けの使い方と、アップデートのお知らせを切り替えて読む。文は短く、今の機能に合わせる
type Who = 'student' | 'teacher';
type Tab = Who | 'updates';

// アップデートのお知らせ(src/updates.ts)
function UpdatesList() {
  return (
    <>
      {UPDATES.map((u) => (
        <section className="help-item" key={u.date}>
          <h3>
            {u.title} <span className="muted small">{u.date.slice(0, 10).replace(/-/g, '/')}</span>
          </h3>
          <ul>
            {u.items.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

// 1つの項目(見出し + 短い文の箇条書き)
function Item({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="help-item">
      <h3>{title}</h3>
      <ul>{children}</ul>
    </section>
  );
}

function StudentHelp() {
  return (
    <>
      <Item title="はじめ方">
        <li>開くとすぐ使える。登録はあとでよい。</li>
        <li>「アカウント」→「ユーザー名で引き継ぐ」で、ユーザー名と4桁の数字を決めておく。機種変更やブラウザのデータを消したときも、これで元に戻せる。</li>
        <li>ユーザー名はニックネームでよい。本名は入れない。</li>
        <li>4桁の数字を忘れたら、先生に作り直してもらえる。</li>
      </Item>
      <Item title="単語を追加する">
        <li>「追加」で英単語や熟語を打つと候補が出る。選ぶと意味の候補が出るので、覚えたい意味を選ぶ。</li>
        <li>熟語は「give up」のように空白を入れてそのまま打つ。「spite」のように2語目以降から打っても「in spite of」が出る。大学受験までの定番熟語（約1000件）は、受験生向けの短い意味と例文つきで出る。候補の「熟語・基本 / 標準 / 発展」は受験での難しさの目安。</li>
        <li>発音記号、カタカナ読み、例文も自動で入る。🔊 で発音を聞ける。</li>
        <li>すでに登録した単語なら、登録済みの意味を教えてくれる。</li>
        <li>「まとめて追加」なら、単語や熟語を1行に1つずつ貼り付けて、順番に登録できる。熟語は空白で分けずに1つとして扱う。</li>
        <li>「📷 カメラ」で単語帳のページをその場で撮ると、英単語を読み取ってまとめて追加に入れられる。撮ってある写真は「🖼 写真から」で選べる。要らない語はタップして外す。写真は保存されない。1日10回まで。</li>
        <li>フォルダを選ぶと、単語を分けて整理できる。その場で新しいフォルダも作れる。</li>
      </Item>
      <Item title="カードで覚える">
        <li>「学習」で5枚ずつ出る。英語を見て意味を考え、タップで裏返して答え合わせする。</li>
        <li>合っていたら右、間違えたら左にスワイプする。間違えたカードは後ろに回り、もう一度出る。</li>
        <li>自信があれば、裏返さずに右へスワイプしてよい。理解度が大きく上がる。</li>
        <li>カードが出ると発音が1回流れる。音を出したくないときは、「学習を始める」の上のチェックを外す。もう一度聞くときは 🔊 を押す。</li>
        <li>出題は「おまかせ」「今日の復習だけ」「苦手だけ」「新しい単語だけ」から選べる。フォルダで範囲も絞れる。</li>
        <li>「おまかせ」は、復習の日が来た単語を先に出し（最大3枚）、残りを新しい単語で埋める（最低2枚）。</li>
      </Item>
      <Item title="理解度と復習">
        <li>単語ごとに理解度（Lv 0〜7）がある。正解すると上がり、間違えると下がる。</li>
        <li>最初のうちは上がりやすい。途中で1回だけやり直した単語も、最後に正解すれば Lv3 までは1つ上がる。「学習中」の単語は半日後にもう一度出る。</li>
        <li>2回以上やり直した単語は上がらない（まだ覚えていない Lv0 だけは1つ上がる）。上の段階ほど、やり直しで大きく下がる。</li>
        <li>上に行くほど上がりにくい。「ほぼ定着」から上は、裏返さずに表のまま正解したときだけ上がる。</li>
        <li>理解度が上がるほど、次の復習までの日が延びる（半日・1日・3日・1週間・2週間・1か月・2か月）。しばらく学習しないと少し下がる。</li>
        <li>「学習」のタブの数字は、今日の復習の数。</li>
      </Item>
      <Item title="今日の目標と連続記録">
        <li>最初は1日2セット（5枚を2回、全部のカードを終える）で、今日の目標を達成。</li>
        <li>目標の下の「目標を変える」で、1日1〜10セット（5〜50枚）から自分で決められる。今日もう目標の数を終えていれば、その場で達成になる。</li>
        <li>毎日続けると、連続日数が伸びる。</li>
      </Item>
      <Item title="終わったあと">
        <li>結果の単語をタップすると、意味や例文を見直せる。</li>
        <li>「間違えた単語だけもう一周」で、間違えた単語だけ練習できる。練習では理解度と目標は変わらない。</li>
      </Item>
      <Item title="まとめて整理する">
        <li>単語帳の「選択」で複数の単語を選び、フォルダの移動や削除をまとめてできる。</li>
        <li>フォルダの作成、名前の変更、削除は「フォルダを管理」から。フォルダを消しても、単語は「未分類」に残る。</li>
      </Item>
      <Item title="復習の通知">
        <li>「アカウント」の「復習の通知」でオンにすると、復習がある日の18時ごろに1回お知らせが届く。</li>
        <li>iPhone は、Safari の共有ボタン →「ホーム画面に追加」で追加し、ホーム画面のアイコンから開いたときだけ通知を使える。</li>
      </Item>
      <Item title="先生とつなぐ">
        <li>先生から招待コードをもらったら、「アカウント」で入力する。先生があなたの単語帳を見たり、単語を追加したりできるようになる。</li>
        <li>先生に見えるのは、単語帳と学習の記録だけ。つなぐのをやめたいときは「解除」を押す。</li>
      </Item>
    </>
  );
}

function TeacherHelp() {
  return (
    <>
      <Item title="はじめ方">
        <li>「アカウント」→「講師（先生）の方はこちら」で、ユーザー名と8文字以上のパスワードを登録する。</li>
        <li>生徒とは別のアカウントになる。ユーザー名はニックネームでよい。</li>
        <li>自分の勉強にも使うなら、生徒としてユーザー名でログインしてから「講師（先生）の方はこちら」で講師にログインする。上に出る「⇄」で、この端末で講師と生徒をすぐ切り替えられる。</li>
      </Item>
      <Item title="生徒とつなぐ">
        <li>「招待コードを発行する」でコードを作り、生徒に伝える。コードは7日間使える。</li>
        <li>生徒が自分の「アカウント」でコードを入力すると、生徒一覧に出る。</li>
        <li>担当をやめるときは、生徒の単語帳の「担当を外す」を押す。単語は消えない。</li>
      </Item>
      <Item title="生徒の単語帳">
        <li>生徒一覧から開くと、生徒の単語帳を見られる。</li>
        <li>「追加」で単語を足せる。先生が足した単語には印が付き、生徒の画面でも分かる。</li>
        <li>単語の編集、フォルダ分け、まとめての移動や削除は、生徒と同じようにできる。</li>
      </Item>
      <Item title="学習状況を見る">
        <li>生徒一覧で、最後に学習した日、復習待ちの数、連続日数が分かる。</li>
        <li>生徒の単語帳の上に、今日の目標、未学習の数、苦手な単語が出る。</li>
        <li>苦手な単語は、間違いの割合が3割以上で、まだ定着していない単語。</li>
      </Item>
      <Item title="PIN を作り直す">
        <li>生徒が4桁の数字を忘れたら、生徒の単語帳の「PIN を作り直す」で新しい数字を作れる。</li>
        <li>新しい数字は、その画面に一度だけ出る。生徒に直接伝え、チャットやメールには残さない。</li>
        <li>ユーザー名を登録していない生徒には使えない。</li>
      </Item>
    </>
  );
}

export default function Help({ role, start, onClose }: { role: Who; start?: Tab; onClose: () => void }) {
  const [who, setWho] = useState<Tab>(start ?? role);
  // お知らせを開いたら、見たことを覚えて印を消す
  useEffect(() => {
    if (who === 'updates') markUpdatesSeen();
  }, [who]);
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet help" role="dialog" aria-label="使い方" onClick={(e) => e.stopPropagation()}>
        <h2 className="title">使い方</h2>
        <div className="seg">
          <button className={who === 'student' ? 'on' : ''} onClick={() => setWho('student')}>
            生徒の方
          </button>
          <button className={who === 'teacher' ? 'on' : ''} onClick={() => setWho('teacher')}>
            先生の方
          </button>
          <button className={who === 'updates' ? 'on' : ''} onClick={() => setWho('updates')}>
            お知らせ
          </button>
        </div>
        {who === 'student' ? <StudentHelp /> : who === 'teacher' ? <TeacherHelp /> : <UpdatesList />}
        <div className="row end">
          <button className="btn primary" onClick={onClose}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
