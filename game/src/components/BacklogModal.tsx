import { useEffect, useRef } from 'react';
import type { BacklogEntry } from '../engine/types';

interface BacklogModalProps {
  entries: BacklogEntry[];
  onClose: () => void;
  onReplayVoice: (entry: BacklogEntry) => void;
  onUiClick: () => void;
  onUiHover: () => void;
}

export default function BacklogModal({
  entries,
  onClose,
  onReplayVoice,
  onUiClick,
  onUiHover,
}: BacklogModalProps) {
  const bodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = bodyRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [entries.length]);

  return (
    <div
      className="mc-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="对话历史回顾"
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) {
          onUiClick();
          onClose();
        }
      }}
    >
      <div className="mc-glass-panel mc-modal-shell" onClick={(e) => e.stopPropagation()}>
        <header className="mc-modal-head">
          <div className="mc-modal-title-group">
            <h2 className="mc-modal-title">对话回顾</h2>
            <span className="mc-modal-en">BACKLOG // {entries.length}</span>
          </div>
          <button
            type="button"
            className="mc-btn mc-modal-close"
            aria-label="关闭"
            onMouseEnter={onUiHover}
            onClick={() => {
              onUiClick();
              onClose();
            }}
          >
            ×
          </button>
        </header>

        <div ref={bodyRef} className="mc-modal-body">
          {entries.length === 0 ? (
            <div className="mc-backlog-empty">暂无对话记录</div>
          ) : (
            <div className="mc-backlog-list">
              {entries.map((entry) => (
                <article
                  key={entry.id}
                  className={`mc-backlog-item kind-${entry.kind}`}
                  style={{ '--log-accent': entry.accent || '#48c8ef' } as React.CSSProperties}
                >
                  {(entry.speaker || entry.kind === 'choice' || entry.voice) && (
                    <div className="mc-backlog-head">
                      <span className="mc-backlog-speaker">
                        <span>{entry.kind === 'choice' ? '◆ 你的选择' : entry.speaker ?? '旁白'}</span>
                        {entry.isComms && <span className="mc-backlog-badge">耳麦</span>}
                        {entry.isOS && <span className="mc-backlog-badge">OS</span>}
                        {entry.tag && !entry.isComms && !entry.isOS && (
                          <span className="mc-backlog-badge">{entry.tag}</span>
                        )}
                        {entry.choiceTag && (
                          <span className="mc-backlog-badge">{entry.choiceTag}</span>
                        )}
                      </span>
                      {entry.voice && (
                        <button
                          type="button"
                          className="mc-btn mc-voice-btn"
                          onMouseEnter={onUiHover}
                          onClick={() => onReplayVoice(entry)}
                        >
                          ▶ 重播语音
                        </button>
                      )}
                    </div>
                  )}
                  <p className={`mc-backlog-text${entry.isOS ? ' is-os' : ''}`}>{entry.text}</p>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
