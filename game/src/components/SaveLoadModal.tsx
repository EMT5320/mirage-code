import { useEffect, useState } from 'react';
import { getBackgroundUrl, getCgUrl } from '../data/loader';
import type { SaveSlot } from '../engine/types';
import { formatTimestamp, getBgFallback, getCgFallbackBg } from './uiHelpers';

interface SlotThumbProps {
  slot: SaveSlot;
}

function SlotThumb({ slot }: SlotThumbProps) {
  const url = slot.cgId ? getCgUrl(slot.cgId) : getBackgroundUrl(slot.bgId);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (url && failedUrl !== url) {
    return (
      <img
        src={url}
        alt={slot.sceneTitle}
        draggable={false}
        onError={() => setFailedUrl(url)}
      />
    );
  }

  const fallbackBg = slot.cgId
    ? getCgFallbackBg(slot.cgId)
    : getBgFallback(slot.bgId, slot.snapshot.hudMode).background;
  return <div style={{ width: '100%', height: '100%', background: fallbackBg }} />;
}

interface PendingConfirm {
  index: number;
  action: 'overwrite' | 'delete';
}

interface SaveLoadModalProps {
  mode: 'save' | 'load';
  saveSlots: (SaveSlot | null)[];
  quickSaveSlot: SaveSlot | null;
  onSave: (index: number) => boolean;
  onLoad: (index: number) => boolean;
  onDelete: (index: number) => boolean;
  onQuickSave: () => boolean;
  onQuickLoad: () => boolean;
  onClose: () => void;
  onUiClick: () => void;
  onUiHover: () => void;
}

export default function SaveLoadModal({
  mode,
  saveSlots,
  quickSaveSlot,
  onSave,
  onLoad,
  onDelete,
  onQuickSave,
  onQuickLoad,
  onClose,
  onUiClick,
  onUiHover,
}: SaveLoadModalProps) {
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);

  useEffect(() => {
    if (!confirm) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setConfirm(null);
      }
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [confirm]);

  const handleSlotClick = (index: number, slot: SaveSlot | null) => {
    if (mode === 'load') {
      if (!slot) return;
      onUiClick();
      onLoad(index);
      return;
    }
    onUiClick();
    if (slot) {
      setConfirm({ index, action: 'overwrite' });
    } else {
      onSave(index);
    }
  };

  return (
    <div
      className="mc-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'save' ? '保存进度' : '读取进度'}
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
            <h2 className="mc-modal-title">{mode === 'save' ? '保存进度' : '读取进度'}</h2>
            <span className="mc-modal-en">{mode === 'save' ? 'SAVE DATA' : 'LOAD DATA'}</span>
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

        <div className="mc-modal-body">
          <div className="mc-qsave-banner">
            <div className="mc-qsave-info">
              <span className="mc-qsave-tag">Q.SAVE</span>
              {quickSaveSlot ? (
                <div style={{ minWidth: 0 }}>
                  <div className="mc-slot-scene">
                    {quickSaveSlot.chapter ? `${quickSaveSlot.chapter} · ` : ''}
                    {quickSaveSlot.sceneTitle}
                  </div>
                  <div className="mc-slot-time">
                    {formatTimestamp(quickSaveSlot.savedAt)} — {quickSaveSlot.excerpt || '……'}
                  </div>
                </div>
              ) : (
                <span className="mc-slot-time">暂无快速存档记录</span>
              )}
            </div>
            {mode === 'save' ? (
              <button
                data-testid="btn-qsave-modal"
                type="button"
                className="mc-btn"
                style={{ minHeight: 34, padding: '4px 14px', fontSize: 13 }}
                onMouseEnter={onUiHover}
                onClick={() => {
                  onUiClick();
                  onQuickSave();
                }}
              >
                写入快速存档
              </button>
            ) : (
              <button
                type="button"
                className="mc-btn"
                style={{ minHeight: 34, padding: '4px 14px', fontSize: 13 }}
                disabled={!quickSaveSlot}
                onMouseEnter={onUiHover}
                onClick={() => {
                  onUiClick();
                  onQuickLoad();
                }}
              >
                读取快速存档
              </button>
            )}
          </div>

          <div className="mc-slot-grid">
            {saveSlots.map((slot, index) => {
              const disabled = mode === 'load' && !slot;
              const isConfirming = confirm?.index === index;
              return (
                <div
                  key={index}
                  data-testid={`save-slot-${index}`}
                  role="button"
                  tabIndex={disabled ? -1 : 0}
                  aria-disabled={disabled}
                  className={`mc-slot-card${disabled ? ' is-disabled' : ''}`}
                  onMouseEnter={() => {
                    if (!disabled) onUiHover();
                  }}
                  onClick={() => {
                    if (!isConfirming) handleSlotClick(index, slot);
                  }}
                  onKeyDown={(e) => {
                    if (!disabled && !isConfirming && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      handleSlotClick(index, slot);
                    }
                  }}
                >
                  <div className="mc-slot-thumb">
                    {slot && <SlotThumb slot={slot} />}
                    <span className="mc-slot-num">NO.{String(index + 1).padStart(2, '0')}</span>
                    {slot && (
                      <button
                        type="button"
                        className="mc-slot-del"
                        aria-label={`删除存档 ${index + 1}`}
                        title="删除存档"
                        onClick={(e) => {
                          e.stopPropagation();
                          onUiClick();
                          setConfirm({ index, action: 'delete' });
                        }}
                      >
                        ×
                      </button>
                    )}
                  </div>

                  <div className="mc-slot-meta">
                    {slot ? (
                      <>
                        <span className="mc-slot-time">
                          {formatTimestamp(slot.savedAt)}
                          {slot.chapter ? ` · ${slot.chapter}` : ''}
                        </span>
                        <span className="mc-slot-scene">{slot.sceneTitle || '未命名场景'}</span>
                        <span className="mc-slot-excerpt">
                          {slot.speaker ? `${slot.speaker}：` : ''}
                          {slot.excerpt || '……'}
                        </span>
                      </>
                    ) : (
                      <div className="mc-slot-empty">
                        <span>EMPTY SLOT</span>
                        <span style={{ fontSize: 10 }}>
                          {mode === 'save' ? '点击保存当前进度' : '空白档位'}
                        </span>
                      </div>
                    )}
                  </div>

                  {isConfirming && (
                    <div
                      className="mc-slot-confirm"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span>
                        {confirm.action === 'overwrite'
                          ? `确定覆盖存档 ${String(index + 1).padStart(2, '0')} 吗？`
                          : `确定删除存档 ${String(index + 1).padStart(2, '0')} 吗？`}
                      </span>
                      <div className="mc-slot-confirm-row">
                        <button
                          type="button"
                          className="mc-btn"
                          onClick={() => {
                            onUiClick();
                            setConfirm(null);
                          }}
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          className="mc-btn mc-btn-primary"
                          onClick={() => {
                            onUiClick();
                            if (confirm.action === 'overwrite') {
                              onSave(index);
                            } else {
                              onDelete(index);
                            }
                            setConfirm(null);
                          }}
                        >
                          确认
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
