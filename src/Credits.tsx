import { CREDITS } from './creditsData';

// クレジット画面: 外部由来のデータ・サービスと、そのライセンス全文(MIT・WordNet)を表示する
export default function Credits({ onClose }: { onClose: () => void }) {
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet credits" role="dialog" aria-label="クレジット" onClick={(e) => e.stopPropagation()}>
        <h2 className="title">クレジット</h2>
        <p className="muted small">このアプリは以下の外部データ・サービスを利用している。</p>
        {CREDITS.map((c) => (
          <section key={c.name} className="credit-item">
            <h3>
              <a href={c.url} target="_blank" rel="noreferrer">
                {c.name}
              </a>
            </h3>
            <p className="small">{c.use}</p>
            <p className="small">
              ライセンス:{' '}
              <a href={c.licenseUrl} target="_blank" rel="noreferrer">
                {c.license}
              </a>
            </p>
            {c.text && (
              <details>
                <summary className="small">著作権表示とライセンス全文</summary>
                <pre className="license-text">{c.text}</pre>
              </details>
            )}
          </section>
        ))}
        <div className="row end">
          <button className="btn primary" onClick={onClose}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
