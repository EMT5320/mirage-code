import type { ChoiceOption } from '../engine/types';
import { inferChoiceSpeaker } from './uiHelpers';

interface ChoicePanelProps {
  choices: ChoiceOption[];
  onSelect: (index: number) => void;
  onUiHover: () => void;
}

export default function ChoicePanel({ choices, onSelect, onUiHover }: ChoicePanelProps) {
  return (
    <div
      className="mc-choice-backdrop"
      data-testid="choice-panel"
      role="group"
      aria-label="剧情选项"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="mc-choice-stack">
        {choices.map((opt, idx) => {
          const speaker = inferChoiceSpeaker(opt);
          return (
            <button
              key={`${opt.index}-${opt.goto}`}
              type="button"
              className="mc-btn mc-choice-btn"
              data-speaker={speaker}
              style={
                {
                  '--choice-idx': idx,
                  ...(opt.accent ? { '--choice-accent': opt.accent } : {}),
                } as React.CSSProperties
              }
              onMouseEnter={onUiHover}
              onClick={() => onSelect(idx)}
            >
              <span className="mc-choice-main">
                <span className="mc-choice-idx">{String(idx + 1).padStart(2, '0')}</span>
                <span className="mc-choice-copy">
                  <span className="mc-choice-label">{opt.label}</span>
                  {opt.hint && <span className="mc-choice-hint">{opt.hint}</span>}
                </span>
              </span>
              {opt.tag && <span className="mc-choice-tag">{opt.tag}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
