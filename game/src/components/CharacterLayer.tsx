import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { assetUrl, getSpriteUrl } from '../data/loader';
import type { CharacterStageState, CharPos, DialogueEntry } from '../engine/types';
import { CHAR_FX_OFFSET_Y } from './uiHelpers';

const POS_PERCENT: Record<CharPos, number> = {
  far_left: 16,
  left: 29,
  center: 50,
  right: 71,
  far_right: 84,
};

interface CharacterSpriteProps {
  char: CharacterStageState;
  focusMode: 'active' | 'soft' | 'dim';
}

function CharacterSprite({ char, focusMode }: CharacterSpriteProps) {
  const resolved = getSpriteUrl(char.id, char.outfit, char.expr);
  const targetUrl = resolved.url;

  const [activeUrl, setActiveUrl] = useState<string | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const pendingImgRef = useRef<HTMLImageElement | null>(null);
  const motionRef = useRef<HTMLDivElement | null>(null);

  // 管理离场过渡，确保首次挂载就为隐藏状态的角色不播放退场动画
  const [rendered, setRendered] = useState<boolean>(char.visible);
  const wasVisibleRef = useRef<boolean>(char.visible);

  useEffect(() => {
    if (char.visible) {
      wasVisibleRef.current = true;
      setRendered(true);
      return;
    }
    if (wasVisibleRef.current) {
      const timer = window.setTimeout(() => {
        setRendered(false);
        wasVisibleRef.current = false;
      }, 360);
      return () => window.clearTimeout(timer);
    }
    setRendered(false);
  }, [char.visible]);

  // 缓存命中时立刻切换到目标表情，避免闪烁
  useLayoutEffect(() => {
    if (activeUrl === targetUrl || failedUrl === targetUrl) return;
    const img = pendingImgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setActiveUrl(targetUrl);
    }
  }, [activeUrl, failedUrl, targetUrl]);

  // animKey 变化时重新触发一次性动画而不卸载 img
  useLayoutEffect(() => {
    const el = motionRef.current;
    if (!el || char.anim === 'none' || char.animKey === 0) return;
    el.style.animation = 'none';
    void el.offsetHeight;
    el.style.animation = '';
  }, [char.anim, char.animKey]);

  if (!rendered) return null;

  const isExiting = !char.visible;
  const isLeftSide = char.pos === 'far_left' || char.pos === 'left';
  const showFallback = failedUrl === targetUrl;
  const needsPending = targetUrl !== activeUrl && !showFallback;
  const fxOffsetY = CHAR_FX_OFFSET_Y[char.id] ?? 0;

  return (
    <div
      className={`mc-char-slot ${focusMode === 'active' ? 'is-active' : 'is-idle'}`}
      style={{ left: `${POS_PERCENT[char.pos] ?? 50}%` }}
      data-char-id={char.id}
    >
      <div
        className={`mc-char-exit${
          isExiting ? ` exit-${char.hideAnim}${isLeftSide ? ' from-left' : ''}` : ''
        }`}
      >
        <div
          className={`mc-char-focus focus-${focusMode}`}
          style={{ '--char-scale': char.scale || 1 } as React.CSSProperties}
        >
          <div
            ref={motionRef}
            className={`mc-char-motion${
              char.anim !== 'none'
                ? ` anim-${char.anim}${char.anim === 'slide_in' && isLeftSide ? ' from-left' : ''}`
                : ''
            }`}
          >
            <div className="mc-char-breath">
              {showFallback ? (
                <div
                  className="mc-char-fallback"
                  style={{ '--char-color': resolved.fallbackColor } as React.CSSProperties}
                >
                  <svg
                    className="mc-char-fallback-silhouette"
                    viewBox="0 0 180 230"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <circle cx="90" cy="64" r="38" />
                    <path d="M26 220C28 158 54 126 90 126C126 126 152 158 154 220Z" />
                  </svg>
                  {resolved.codename && (
                    <span className="mc-char-fallback-code">{resolved.codename}</span>
                  )}
                  <span className="mc-char-fallback-name">{resolved.displayName}</span>
                  <span className="mc-char-fallback-expr">
                    {resolved.outfit} · {resolved.expr}
                  </span>
                </div>
              ) : (
                <>
                  {activeUrl && (
                    <img
                      src={activeUrl}
                      alt={resolved.displayName}
                      className="mc-char-img"
                      draggable={false}
                      onError={() => {
                        setActiveUrl(null);
                        setFailedUrl(activeUrl);
                      }}
                    />
                  )}
                  {needsPending && (
                    <img
                      ref={pendingImgRef}
                      src={targetUrl}
                      alt=""
                      className="mc-char-img is-pending"
                      draggable={false}
                      onLoad={() => {
                        setFailedUrl(null);
                        setActiveUrl(targetUrl);
                      }}
                      onError={() => {
                        setActiveUrl(null);
                        setFailedUrl(targetUrl);
                      }}
                    />
                  )}
                </>
              )}

              {char.id === 'mahiru' && !isExiting && (
                <div className="mc-mahiru-drone" aria-hidden="true">
                  <img
                    src={assetUrl('ui/drone_mahiru.svg')}
                    alt=""
                    className="mc-drone-float"
                    draggable={false}
                  />
                </div>
              )}

              {char.fx !== 'none' && !isExiting && (
                <div
                  key={`${char.id}-${char.fx}`}
                  className={`mc-char-fx fx-${char.fx}`}
                  style={{ '--fx-offset-y': `${fxOffsetY}px` } as React.CSSProperties}
                  aria-hidden="true"
                >
                  <img
                    src={assetUrl(`ui/fx_${char.fx}.svg`)}
                    alt=""
                    className="mc-fx-inner"
                    draggable={false}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface CharacterLayerProps {
  characters: Record<string, CharacterStageState>;
  currentDialogue: DialogueEntry | null;
  hasActiveCg: boolean;
}

export default function CharacterLayer({
  characters,
  currentDialogue,
  hasActiveCg,
}: CharacterLayerProps) {
  const list = Object.values(characters);
  const speakerId = currentDialogue?.isComms ? null : currentDialogue?.speakerId ?? null;
  const visibleIds = new Set(list.filter((c) => c.visible).map((c) => c.id));
  const speakerIsOnStage = Boolean(speakerId && visibleIds.has(speakerId));

  return (
    <div
      className={`mc-char-layer${hasActiveCg ? ' is-behind-cg' : ''}`}
      aria-hidden="true"
    >
      {list.map((char) => {
        let focusMode: 'active' | 'soft' | 'dim' = 'soft';
        if (speakerIsOnStage) {
          focusMode = char.id === speakerId ? 'active' : 'dim';
        }
        return <CharacterSprite key={char.id} char={char} focusMode={focusMode} />;
      })}
    </div>
  );
}
