import { useState } from 'react';
import {
  assetUrl,
  getAllCgs,
  getBackgroundUrl,
  getCgUrl,
  getCharacterDisplayInfo,
} from '../data/loader';
import type { EndingState, ModalType } from '../engine/types';
import { getCgFallbackBg, HEROINE_IDS } from './uiHelpers';

interface EndingCgThumbProps {
  id: string;
  name: string;
  unlocked: boolean;
  onClick: () => void;
  onHover: () => void;
}

function EndingCgThumb({ id, name, unlocked, onClick, onHover }: EndingCgThumbProps) {
  const url = getCgUrl(id);
  const [errored, setErrored] = useState(false);

  return (
    <button
      type="button"
      className="mc-ending-cg-btn"
      onMouseEnter={onHover}
      onClick={onClick}
    >
      {unlocked ? (
        url && !errored ? (
          <img
            src={url}
            alt={name}
            className="mc-ending-cg-img"
            draggable={false}
            onError={() => setErrored(true)}
          />
        ) : (
          <div
            style={{
              width: '100%',
              height: '100%',
              background: getCgFallbackBg(id),
              display: 'grid',
              placeItems: 'center',
              color: '#ffd681',
              fontFamily: 'var(--mc-font-mono)',
              fontSize: 12,
              letterSpacing: '0.14em',
            }}
          >
            UNLOCKED // {id.toUpperCase()}
          </div>
        )
      ) : (
        <div className="mc-cg-locked" style={{ gap: 6 }}>
          <img
            src={assetUrl('ui/badge_silver.svg')}
            alt=""
            style={{ width: 32, height: 32, opacity: 0.72 }}
            draggable={false}
          />
          <span className="mc-cg-locked-text" style={{ fontSize: 11 }}>
            LOCKED
          </span>
        </div>
      )}
      <span className="mc-ending-cg-cap">{unlocked ? name : '未解锁事件 CG'}</span>
    </button>
  );
}

interface EndingScreenProps {
  ending: EndingState | null;
  affection: Record<string, number>;
  unlockedCgs: string[];
  onReturnToTitle: () => void;
  onReplayChoice: () => void;
  onOpenModal: (modal: Exclude<ModalType, null>) => void;
  onUiClick: () => void;
  onUiHover: () => void;
}

export default function EndingScreen({
  ending,
  affection,
  unlockedCgs,
  onReturnToTitle,
  onReplayChoice,
  onOpenModal,
  onUiClick,
  onUiHover,
}: EndingScreenProps) {
  const bgUrl = getBackgroundUrl('bg_title_island');
  const [bgError, setBgError] = useState(false);
  const allCgs = getAllCgs();

  return (
    <section
      className="mc-ending-screen"
      data-testid="ending-screen"
      aria-label="试玩版尾声"
    >
      {bgUrl && !bgError && (
        <img
          src={bgUrl}
          alt=""
          className="mc-ending-bg"
          draggable={false}
          onError={() => setBgError(true)}
        />
      )}
      <div className="mc-ending-scrim" aria-hidden="true" />

      <div className="mc-glass-panel mc-ending-card">
        <img
          src={assetUrl('ui/badge_whiterook.svg')}
          alt="White Rook"
          className="mc-ending-emblem"
          draggable={false}
        />
        <h1 className="mc-ending-title">{ending?.title ?? 'MIRAGE☆CODE — DEMO CLEAR'}</h1>
        <p className="mc-ending-subtitle">
          {ending?.subtitle ?? '下一话：《假扮情侣潜入大作战！》敬请期待'}
        </p>

        <div className="mc-ending-grid">
          {HEROINE_IDS.map((id) => {
            const info = getCharacterDisplayInfo(id);
            const score = Math.max(0, Number(affection[id] ?? 0));
            const pct = Math.min(100, Math.round((score / 5) * 100));
            return (
              <div key={id} className="mc-aff-card" data-speaker={id}>
                <span className="mc-aff-code">{info.codename ?? id.toUpperCase()}</span>
                <span className="mc-aff-name">{info.name}</span>
                <div className="mc-aff-meter" aria-hidden="true">
                  <div className="mc-aff-fill" style={{ width: `${pct}%` }} />
                </div>
                <span className="mc-aff-val">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M12 21s-7-4.35-9.33-8.36C.72 9.3 2.52 5.2 6.2 4.35c2.1-.48 4.24.3 5.8 2.02 1.56-1.72 3.7-2.5 5.8-2.02 3.68.85 5.48 4.95 3.53 8.29C19 16.65 12 21 12 21z" />
                  </svg>
                  好感 {score}
                </span>
              </div>
            );
          })}
        </div>

        {allCgs.length > 0 && (
          <div className="mc-ending-cgs">
            {allCgs.slice(0, 2).map((cg) => (
              <EndingCgThumb
                key={cg.id}
                id={cg.id}
                name={cg.name}
                unlocked={unlockedCgs.includes(cg.id)}
                onHover={onUiHover}
                onClick={() => {
                  onUiClick();
                  onOpenModal('gallery');
                }}
              />
            ))}
          </div>
        )}

        <div className="mc-ending-actions">
          <button
            type="button"
            className="mc-btn mc-btn-primary"
            onMouseEnter={onUiHover}
            onClick={() => {
              onUiClick();
              onReplayChoice();
            }}
          >
            重玩数学课分支 (REPLAY CHOICE)
          </button>
          <button
            type="button"
            className="mc-btn"
            onMouseEnter={onUiHover}
            onClick={() => {
              onUiClick();
              onOpenModal('gallery');
            }}
          >
            CG 鉴赏室 (GALLERY)
          </button>
          <button
            type="button"
            className="mc-btn"
            onMouseEnter={onUiHover}
            onClick={() => {
              onUiClick();
              onReturnToTitle();
            }}
          >
            回标题界面 (TITLE)
          </button>
        </div>
      </div>
    </section>
  );
}
