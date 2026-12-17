import { assetUrl } from '../data/loader';
import type { ActiveEffect, HudMessage, HudMode, ToastItem } from '../engine/types';

interface HudLayerProps {
  showStageChrome: boolean;
  hudMode: HudMode;
  chapter: string;
  sceneTitle: string;
  autoMode: boolean;
  skipMode: boolean;
  ctrlSkipping: boolean;
  uiHidden: boolean;
  hudMessages: HudMessage[];
  toasts: ToastItem[];
  activeEffect: ActiveEffect | null;
  onDismissHudMessage: (id: string) => void;
  onDismissToast: (id: string) => void;
}

const HUD_MODE_LABELS: Partial<Record<HudMode, string>> = {
  briefing: 'BRIEFING',
  stealth: 'STEALTH',
  alert: 'ALERT',
};

function ToastGlyph({ type }: { type: ToastItem['type'] }) {
  if (type === 'affection') {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 21s-7-4.35-9.33-8.36C.72 9.3 2.52 5.2 6.2 4.35c2.1-.48 4.24.3 5.8 2.02 1.56-1.72 3.7-2.5 5.8-2.02 3.68.85 5.48 4.95 3.53 8.29C19 16.65 12 21 12 21z" />
      </svg>
    );
  }
  if (type === 'unlock') {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12 2l2.6 6.7L21.5 9l-5.3 4.5 1.7 6.8L12 16.6 6.1 20.3l1.7-6.8L2.5 9l6.9-.3L12 2z" />
      </svg>
    );
  }
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2L14.8 9.2L22 12L14.8 14.8L12 22L9.2 14.8L2 12L9.2 9.2L12 2Z" />
    </svg>
  );
}

export default function HudLayer({
  showStageChrome,
  hudMode,
  chapter,
  sceneTitle,
  autoMode,
  skipMode,
  ctrlSkipping,
  uiHidden,
  hudMessages,
  toasts,
  activeEffect,
  onDismissHudMessage,
  onDismissToast,
}: HudLayerProps) {
  const modeLabel = HUD_MODE_LABELS[hudMode];
  const isSkipping = skipMode || ctrlSkipping;

  const badgeSrc =
    hudMode === 'stealth' || hudMode === 'alert'
      ? assetUrl('ui/badge_silver.svg')
      : hudMode === 'briefing'
        ? assetUrl('ui/badge_whiterook.svg')
        : null;

  return (
    <>
      {showStageChrome && activeEffect && activeEffect.type !== 'shake' && activeEffect.type !== 'shake_heavy' && (
        <div
          key={activeEffect.key}
          className="mc-effect-layer"
          style={{ '--mc-eff-dur': `${Math.max(120, activeEffect.duration)}ms` } as React.CSSProperties}
          aria-hidden="true"
        >
          {activeEffect.type === 'flash' && <div className="mc-eff-flash" />}
          {activeEffect.type === 'flash_red' && <div className="mc-eff-flash-red" />}
          {activeEffect.type === 'fade_black' && <div className="mc-eff-fade-black" />}
          {activeEffect.type === 'scan' && <div className="mc-eff-scan" />}
          {activeEffect.type === 'spotlight' && <div className="mc-eff-spotlight" />}
          {activeEffect.type === 'curtain_close' && (
            <>
              <div className="mc-eff-curtain close left" />
              <div className="mc-eff-curtain close right" />
            </>
          )}
          {activeEffect.type === 'curtain_open' && (
            <>
              <div className="mc-eff-curtain open left" />
              <div className="mc-eff-curtain open right" />
            </>
          )}
        </div>
      )}

      {showStageChrome && hudMode !== 'normal' && (
        <div className={`mc-hud-overlay${uiHidden ? ' is-hidden' : ''}`} aria-hidden="true">
          {hudMode === 'briefing' && (
            <>
              <div className="mc-hud-grid-briefing" />
              <div className="mc-hud-scan-beam" />
            </>
          )}
          {(hudMode === 'briefing' || hudMode === 'stealth' || hudMode === 'alert') && (
            <>
              <span className="mc-hud-corner tl" />
              <span className="mc-hud-corner tr" />
              <span className="mc-hud-corner bl" />
              <span className="mc-hud-corner br" />
            </>
          )}
          {hudMode === 'alert' && <div className="mc-hud-alert-vignette" />}
        </div>
      )}

      {showStageChrome && (
        <div className={`mc-hud-top${uiHidden ? ' is-hidden' : ''}`}>
          {(chapter || sceneTitle) ? (
            <div className="mc-glass-panel mc-scene-pill">
              {badgeSrc ? (
                <img src={badgeSrc} alt="" className="mc-scene-badge" draggable={false} />
              ) : (
                <span className="mc-scene-dot" />
              )}
              <div className="mc-scene-meta">
                {chapter && <span className="mc-scene-chapter">{chapter}</span>}
                {sceneTitle && <span className="mc-scene-title">{sceneTitle}</span>}
              </div>
            </div>
          ) : (
            <div />
          )}

          <div className="mc-hud-chips">
            {modeLabel && (
              <span
                className={`mc-glass-panel mc-status-chip mc-mode-chip${hudMode === 'alert' ? ' is-alert' : ''}`}
              >
                <span className="mc-signal-dot" />
                {modeLabel}
              </span>
            )}
            {autoMode && (
              <span className="mc-glass-panel mc-status-chip">
                <span className="mc-signal-dot" />
                AUTO
              </span>
            )}
            {isSkipping && (
              <span className="mc-glass-panel mc-status-chip">
                <span className="mc-signal-dot" />
                SKIP
              </span>
            )}
          </div>
        </div>
      )}

      {(hudMessages.length > 0 || toasts.length > 0) && !uiHidden && (
        <div className="mc-notify-stack" aria-live="polite">
          {showStageChrome &&
            hudMessages.map((msg) => (
              <div
                key={msg.id}
                role="status"
                className="mc-glass-panel mc-hud-msg-card"
                style={{ '--msg-accent': msg.accent } as React.CSSProperties}
                onClick={(e) => {
                  e.stopPropagation();
                  onDismissHudMessage(msg.id);
                }}
                title="点击关闭"
              >
                <span className="mc-hud-msg-stripe" />
                <div className="mc-hud-msg-head">
                  <span className="mc-hud-msg-from">{msg.from}</span>
                  {msg.code && <span className="mc-hud-msg-code">{msg.code}</span>}
                </div>
                <p className="mc-hud-msg-body">{msg.message}</p>
              </div>
            ))}

          {toasts.map((toast) => (
            <div
              key={toast.id}
              role="status"
              className={`mc-glass-panel mc-toast-pill type-${toast.type}`}
              style={
                toast.accent
                  ? ({ '--toast-accent': toast.accent } as React.CSSProperties)
                  : undefined
              }
              onClick={(e) => {
                e.stopPropagation();
                onDismissToast(toast.id);
              }}
            >
              <span className="mc-toast-glyph">
                <ToastGlyph type={toast.type} />
              </span>
              <span>{toast.text}</span>
              {toast.type === 'affection' && typeof toast.delta === 'number' && toast.delta > 0 && (
                <span className="mc-toast-delta">+{toast.delta}</span>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
