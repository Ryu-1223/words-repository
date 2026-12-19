import { MAX_LEVEL, STAGES, stageCounts, stageOf } from './srs';
import type { Word } from './types';

// 理解度レベルの表示: 7つの目盛りと段階名
export default function LevelMeter({ level, compact = false }: { level: number; compact?: boolean }) {
  const stage = stageOf(level);
  return (
    <span className={`level ${stage.key} ${compact ? 'compact' : ''}`} title={`理解度 Lv ${level} / ${MAX_LEVEL}`}>
      <span className="level-dots" aria-hidden>
        {Array.from({ length: MAX_LEVEL }, (_, i) => (
          <i key={i} className={i < level ? 'on' : ''} />
        ))}
      </span>
      <span className="level-label">{stage.label}</span>
    </span>
  );
}

const STAGE_LABEL = { new: '未習得', learning: '学習中', growing: '定着中', almost: 'ほぼ定着', mastered: '定着' };

// 単語帳全体の理解度の内訳(横棒と語数)
export function StageSummary({ words }: { words: Word[] }) {
  const c = stageCounts(words);
  const total = words.length || 1;
  return (
    <div className="stage-summary">
      <div className="stage-bar">
        {STAGES.map((k) => (c[k] ? <i key={k} className={k} style={{ width: `${(c[k] / total) * 100}%` }} /> : null))}
      </div>
      <div className="stage-legend">
        {STAGES.map((k) => (
          <span key={k} className={k}>
            {STAGE_LABEL[k]} {c[k]}
          </span>
        ))}
      </div>
    </div>
  );
}
