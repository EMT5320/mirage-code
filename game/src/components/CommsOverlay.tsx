import { useLayoutEffect, useRef, useState } from 'react';
import { getSpriteUrl } from '../data/loader';
import type { CommsSlot, CommsState, DialogueEntry } from '../engine/types';
import { CHAR_COMMS_OBJECT_POS } from './uiHelpers';

interface CommsCardProps {
  comms: CommsState;
  isSpeaking: boolean;
  anyCommsSpeaking: boolean;
}

function CommsCard({ comms, isSpeaking, anyCommsSpeaking }: CommsCardProps) {
  const resolved = getSpriteUrl(comms.id, comms.outfit, comms.expr);
  const targetUrl = resolved.url;

  const [activeUrl, setActiveUrl] = useState<string | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const pendingRef = useRef<HTMLImageElement | null>(null);
  const cardMotionRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (activeUrl === targetUrl || failedUrl === targetUrl) return;
    const img = pendingRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setActiveUrl(targetUrl);
    }
  }, [activeUrl, failedUrl, targetUrl]);

  useLayoutEffect(() => {
    const el = cardMotionRef.current;
    if (!el || comms.anim === 'none') return;
    el.style.animation = 'none';
    void el.offsetHeight;
    el.style.animation = '';
  }, [comms.anim, comms.animKey]);

  const showFallback = failedUrl === targetUrl;
  const needsPending = targetUrl !== activeUrl && !showFallback;
  const channelCode = comms.slot === 'left' ? 'CH-01' : 'CH-02';
  const objPos = CHAR_COMMS_OBJECT_POS[comms.id] ?? '50% 12%';
  const monogram = resolved.displayName.slice(0, 1);

  return (
    <div
      className={`mc-glass-panel mc-comms-card slot-${comms.slot}${
        isSpeaking ? ' is-speaking' : anyCommsSpeaking ? ' is-listening' : ''
      }`}
      data-speaker={comms.id}
      data-testid={`comms-${comms.slot}`}
    >
      <div
        ref={cardMotionRef}
        className={`mc-comms-content${comms.anim !== 'none' ? ` mc-char-motion anim-${comms.anim}` : ''}`}
      >
        <div className="mc-comms-top">
          <span className="mc-comms-channel">
            <span className="mc-comms-dot" />
            {channelCode} // ENCRYPTED
          </span>
        </div>

        <div className="mc-comms-portrait">
          {showFallback ? (
            <div className="mc-comms-monogram">{monogram}</div>
          ) : (
            <>
              {activeUrl && (
                <img
                  src={activeUrl}
                  alt={resolved.displayName}
                  className="mc-comms-img"
                  style={{ '--comms-pos': objPos } as React.CSSProperties}
                  draggable={false}
                  onError={() => {
                    setActiveUrl(null);
                    setFailedUrl(activeUrl);
                  }}
                />
              )}
              {needsPending && (
                <img
                  ref={pendingRef}
                  src={targetUrl}
                  alt=""
                  className="mc-comms-img is-pending"
                  style={{ '--comms-pos': objPos } as React.CSSProperties}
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
          <div className="mc-comms-scanlines" aria-hidden="true" />
        </div>

        <div className="mc-comms-foot">
          <div className="mc-comms-id">
            <span className="mc-comms-name">{resolved.displayName}</span>
            <span className="mc-comms-codename">{comms.label}</span>
          </div>
          <div className="mc-comms-signal">
            <div className="mc-eq" aria-hidden="true">
              {Array.from({ length: 11 }, (_, i) => (
                <span key={i} className="mc-eq-bar" />
              ))}
            </div>
            <span>{isSpeaking ? 'TX' : 'SYNC'}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

interface CommsOverlayProps {
  comms: Record<CommsSlot, CommsState | null>;
  currentDialogue: DialogueEntry | null;
  uiHidden: boolean;
}

export default function CommsOverlay({
  comms,
  currentDialogue,
  uiHidden,
}: CommsOverlayProps) {
  const left = comms.left;
  const right = comms.right;
  if (!left && !right) return null;

  const activeSpeakerId = currentDialogue?.isComms ? currentDialogue.speakerId : null;
  const anyCommsSpeaking = Boolean(activeSpeakerId);

  return (
    <div className={`mc-comms-layer${uiHidden ? ' is-hidden' : ''}`} aria-live="polite">
      {left && (
        <CommsCard
          key={`left-${left.id}`}
          comms={left}
          isSpeaking={activeSpeakerId === left.id}
          anyCommsSpeaking={anyCommsSpeaking}
        />
      )}
      {right && (
        <CommsCard
          key={`right-${right.id}`}
          comms={right}
          isSpeaking={activeSpeakerId === right.id}
          anyCommsSpeaking={anyCommsSpeaking}
        />
      )}
    </div>
  );
}
