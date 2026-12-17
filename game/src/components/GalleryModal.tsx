import { useEffect, useMemo, useState } from 'react';
import { assetUrl, getAllCgs, getCgUrl } from '../data/loader';
import type { CgAsset } from '../engine/types';
import { getCgFallbackBg } from './uiHelpers';

interface CgMediaProps {
  cg: CgAsset;
  className: string;
  large?: boolean;
}

function CgMedia({ cg, className, large = false }: CgMediaProps) {
  const url = getCgUrl(cg.id);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (url && failedUrl !== url) {
    return (
      <img
        src={url}
        alt={cg.name}
        className={className}
        draggable={false}
        onError={() => setFailedUrl(url)}
      />
    );
  }

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        background: getCgFallbackBg(cg.id),
        display: 'grid',
        placeItems: 'center',
        color: '#f4f9ff',
        textAlign: 'center',
        padding: 20,
      }}
    >
      <div>
        <div
          style={{
            fontFamily: 'var(--mc-font-mono)',
            fontSize: large ? 14 : 11,
            letterSpacing: '0.16em',
            color: '#ffd681',
            marginBottom: 6,
          }}
        >
          EVENT CG // {cg.id.toUpperCase()}
        </div>
        <div style={{ fontSize: large ? 22 : 14, fontWeight: 700 }}>{cg.name}</div>
      </div>
    </div>
  );
}

interface GalleryModalProps {
  unlockedCgs: string[];
  onClose: () => void;
  onUiClick: () => void;
  onUiHover: () => void;
}

export default function GalleryModal({
  unlockedCgs,
  onClose,
  onUiClick,
  onUiHover,
}: GalleryModalProps) {
  const allCgs = getAllCgs();
  const unlockedList = useMemo(
    () => allCgs.filter((cg) => unlockedCgs.includes(cg.id)),
    [allCgs, unlockedCgs],
  );
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setLightboxIdx(null);
      } else if (e.key === 'ArrowLeft' && unlockedList.length > 1) {
        e.preventDefault();
        setLightboxIdx((i) => (i === null ? null : (i - 1 + unlockedList.length) % unlockedList.length));
      } else if (e.key === 'ArrowRight' && unlockedList.length > 1) {
        e.preventDefault();
        setLightboxIdx((i) => (i === null ? null : (i + 1) % unlockedList.length));
      }
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [lightboxIdx, unlockedList.length]);

  const activeCg = lightboxIdx !== null ? unlockedList[lightboxIdx] ?? null : null;

  return (
    <div
      className="mc-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="CG 鉴赏室"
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
            <h2 className="mc-modal-title">CG 鉴赏室</h2>
            <span className="mc-modal-en">
              GALLERY // {unlockedList.length} / {allCgs.length}
            </span>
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
          <div className="mc-gallery-grid">
            {allCgs.map((cg) => {
              const unlocked = unlockedCgs.includes(cg.id);
              return (
                <button
                  key={cg.id}
                  type="button"
                  className="mc-cg-card"
                  disabled={!unlocked}
                  onMouseEnter={() => {
                    if (unlocked) onUiHover();
                  }}
                  onClick={() => {
                    if (!unlocked) return;
                    const idx = unlockedList.findIndex((item) => item.id === cg.id);
                    if (idx >= 0) {
                      onUiClick();
                      setLightboxIdx(idx);
                    }
                  }}
                >
                  <div className="mc-cg-card-media">
                    {unlocked ? (
                      <CgMedia cg={cg} className="mc-cg-thumb" />
                    ) : (
                      <div className="mc-cg-locked">
                        <img
                          src={assetUrl('ui/badge_silver.svg')}
                          alt=""
                          className="mc-cg-locked-badge"
                          draggable={false}
                        />
                        <span className="mc-cg-locked-text">LOCKED // CLASSIFIED</span>
                      </div>
                    )}
                  </div>
                  <div className="mc-cg-card-info">
                    <div className="mc-cg-card-scene">{cg.scene}</div>
                    <div className="mc-cg-card-name">
                      {unlocked ? cg.name : '推进剧情以解锁此事件 CG'}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {activeCg && lightboxIdx !== null && (
        <div
          className="mc-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={activeCg.name}
          onClick={(e) => {
            e.stopPropagation();
            setLightboxIdx(null);
          }}
        >
          <CgMedia cg={activeCg} className="mc-lightbox-img" large />
          <div className="mc-lightbox-bar" onClick={(e) => e.stopPropagation()}>
            <span style={{ fontSize: 14, fontWeight: 700 }}>
              {activeCg.name} ({lightboxIdx + 1} / {unlockedList.length})
            </span>
            <div className="mc-lightbox-nav">
              {unlockedList.length > 1 && (
                <>
                  <button
                    type="button"
                    className="mc-btn"
                    onClick={() => {
                      onUiClick();
                      setLightboxIdx(
                        (lightboxIdx - 1 + unlockedList.length) % unlockedList.length,
                      );
                    }}
                  >
                    上一张
                  </button>
                  <button
                    type="button"
                    className="mc-btn"
                    onClick={() => {
                      onUiClick();
                      setLightboxIdx((lightboxIdx + 1) % unlockedList.length);
                    }}
                  >
                    下一张
                  </button>
                </>
              )}
              <button
                type="button"
                className="mc-btn mc-btn-primary"
                onClick={() => {
                  onUiClick();
                  setLightboxIdx(null);
                }}
              >
                关闭
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
