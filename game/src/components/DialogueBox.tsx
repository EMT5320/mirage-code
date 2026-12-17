import { assetUrl } from '../data/loader';
import type { DialogueEntry, ModalType } from '../engine/types';

interface DialogueBoxProps {
  dialogue: DialogueEntry | null;
  displayedText: string;
  isTyping: boolean;
  hasChoices: boolean;
  autoMode: boolean;
  skipMode: boolean;
  ctrlSkipping: boolean;
  uiHidden: boolean;
  onAdvance: () => void;
  onQuickSave: () => void;
  onQuickLoad: () => void;
  onOpenModal: (modal: Exclude<ModalType, null>) => void;
  onToggleAuto: () => void;
  onToggleSkip: () => void;
  onHideUi: () => void;
  onRequestTitle: () => void;
  onUiClick: () => void;
  onUiHover: () => void;
}

export default function DialogueBox({
  dialogue,
  displayedText,
  isTyping,
  hasChoices,
  autoMode,
  skipMode,
  ctrlSkipping,
  uiHidden,
  onAdvance,
  onQuickSave,
  onQuickLoad,
  onOpenModal,
  onToggleAuto,
  onToggleSkip,
  onHideUi,
  onRequestTitle,
  onUiClick,
  onUiHover,
}: DialogueBoxProps) {
  if (!dialogue && !displayedText) return null;

  const speaker = dialogue?.speaker ?? null;
  const speakerId = dialogue?.speakerId ?? undefined;
  const tag = dialogue?.tag ?? null;
  const isOS = Boolean(dialogue?.isOS);
  const isWhisper = Boolean(dialogue?.isWhisper);
  const isComms = Boolean(dialogue?.isComms);
  const showCursor = !isTyping && !hasChoices && Boolean(displayedText);
  const isSkipping = skipMode || ctrlSkipping;

  const runAction = (e: React.MouseEvent, fn: () => void) => {
    e.stopPropagation();
    onUiClick();
    fn();
  };

  return (
    <section
      className={`mc-dialogue-wrap${uiHidden ? ' is-hidden' : ''}`}
      data-speaker={speakerId}
      data-testid="dialogue-box"
      aria-label="对话窗口"
      onClick={(e) => {
        e.stopPropagation();
        onAdvance();
      }}
    >
      <div className="mc-glass-panel mc-chamfer mc-dialogue-plate" aria-hidden="true">
        <svg className="mc-dialogue-star" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 1L14.6 9.4L23 12L14.6 14.6L12 23L9.4 14.6L1 12L9.4 9.4L12 1Z" />
        </svg>
      </div>

      {speaker && (
        <div
          className="mc-nameplate"
          data-speaker={speakerId}
          style={
            !speakerId && dialogue?.accent
              ? ({ '--mc-speaker': dialogue.accent } as React.CSSProperties)
              : undefined
          }
        >
          <span className="mc-nameplate-stripe" aria-hidden="true" />
          <div className="mc-nameplate-inner">
            <svg className="mc-nameplate-star" viewBox="0 0 20 20" aria-hidden="true">
              <path fill="currentColor" d="M10 0Q11 9 20 10Q11 11 10 20Q9 11 0 10Q9 9 10 0Z" />
              <path fill="white" d="M10 6L12 10L10 14L8 10Z" />
            </svg>
            <span className="mc-nameplate-text">{speaker}</span>
            {tag && (
              <span className="mc-nameplate-tag">
                {isComms && (
                  <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                    <rect x="1" y="6" width="2" height="4" rx="1" />
                    <rect x="5" y="3" width="2" height="10" rx="1" />
                    <rect x="9" y="5" width="2" height="6" rx="1" />
                    <rect x="13" y="2" width="2" height="12" rx="1" />
                  </svg>
                )}
                {tag}
              </span>
            )}
          </div>
        </div>
      )}

      <div className="mc-dialogue-body">
        <p
          className={`mc-dialogue-text${isOS ? ' is-os' : ''}${
            isWhisper ? ' is-whisper' : ''
          }${!speaker ? ' is-narration' : ''}`}
        >
          {displayedText}
        </p>
        {showCursor && (
          <span className="mc-cursor-wrap" aria-hidden="true">
            <img
              src={assetUrl('ui/next_cursor.svg')}
              alt=""
              className="mc-cursor-img"
              draggable={false}
            />
          </span>
        )}
      </div>

      <div className="mc-quickbar" role="toolbar" aria-label="快捷操作">
        <button
          type="button"
          className="mc-qbtn"
          onMouseEnter={onUiHover}
          onClick={(e) => runAction(e, onQuickSave)}
        >
          Q.SAVE
        </button>
        <button
          type="button"
          className="mc-qbtn"
          onMouseEnter={onUiHover}
          onClick={(e) => runAction(e, onQuickLoad)}
        >
          Q.LOAD
        </button>
        <span className="mc-qbtn-sep" aria-hidden="true" />
        <button
          type="button"
          className="mc-qbtn"
          onMouseEnter={onUiHover}
          onClick={(e) => runAction(e, () => onOpenModal('save'))}
        >
          SAVE
        </button>
        <button
          type="button"
          className="mc-qbtn"
          onMouseEnter={onUiHover}
          onClick={(e) => runAction(e, () => onOpenModal('load'))}
        >
          LOAD
        </button>
        <button
          type="button"
          className="mc-qbtn"
          onMouseEnter={onUiHover}
          onClick={(e) => runAction(e, () => onOpenModal('backlog'))}
        >
          LOG
        </button>
        <span className="mc-qbtn-sep" aria-hidden="true" />
        <button
          type="button"
          className="mc-qbtn"
          aria-pressed={autoMode}
          onMouseEnter={onUiHover}
          onClick={(e) => runAction(e, onToggleAuto)}
        >
          AUTO
        </button>
        <button
          type="button"
          className="mc-qbtn"
          aria-pressed={isSkipping}
          onMouseEnter={onUiHover}
          onClick={(e) => runAction(e, onToggleSkip)}
        >
          SKIP
        </button>
        <button
          type="button"
          className="mc-qbtn"
          onMouseEnter={onUiHover}
          onClick={(e) => runAction(e, onHideUi)}
        >
          HIDE
        </button>
        <span className="mc-qbtn-sep" aria-hidden="true" />
        <button
          type="button"
          className="mc-qbtn"
          onMouseEnter={onUiHover}
          onClick={(e) => runAction(e, () => onOpenModal('config'))}
        >
          SYS
        </button>
        <button
          type="button"
          className="mc-qbtn"
          onMouseEnter={onUiHover}
          onClick={(e) => runAction(e, onRequestTitle)}
        >
          TITLE
        </button>
      </div>
    </section>
  );
}
