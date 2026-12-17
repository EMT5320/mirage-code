import { useEffect, useMemo, useRef, useState } from 'react';
import { assetUrl, getAllCgs, getBackgroundUrl } from '../data/loader';
import type { ModalType, SaveSlot } from '../engine/types';

interface ParticleSpec {
  id: number;
  kind: 'bokeh' | 'star' | 'petal';
  x: string;
  y: string;
  size: string;
  dur: string;
  delay: string;
  dx: string;
  opacity: number;
  color?: string;
}

const PARTICLES: ParticleSpec[] = [
  { id: 1, kind: 'bokeh', x: '12%', y: '78%', size: '18px', dur: '9.5s', delay: '-1s', dx: '42px', opacity: 0.68 },
  { id: 2, kind: 'bokeh', x: '28%', y: '86%', size: '12px', dur: '11s', delay: '-4s', dx: '56px', opacity: 0.52 },
  { id: 3, kind: 'bokeh', x: '46%', y: '74%', size: '22px', dur: '12.5s', delay: '-2.5s', dx: '34px', opacity: 0.45 },
  { id: 4, kind: 'bokeh', x: '66%', y: '82%', size: '16px', dur: '10.2s', delay: '-6s', dx: '62px', opacity: 0.62 },
  { id: 5, kind: 'bokeh', x: '84%', y: '68%', size: '24px', dur: '13s', delay: '-3s', dx: '40px', opacity: 0.48 },
  { id: 6, kind: 'bokeh', x: '92%', y: '88%', size: '14px', dur: '8.8s', delay: '-5s', dx: '-28px', opacity: 0.56 },
  { id: 7, kind: 'petal', x: '36%', y: '28%', size: '14px', dur: '11.4s', delay: '-2s', dx: '92px', opacity: 0.72 },
  { id: 8, kind: 'petal', x: '58%', y: '20%', size: '11px', dur: '9.6s', delay: '-5.5s', dx: '76px', opacity: 0.66 },
  { id: 9, kind: 'petal', x: '76%', y: '44%', size: '13px', dur: '12s', delay: '-1.5s', dx: '68px', opacity: 0.6 },
  { id: 10, kind: 'petal', x: '20%', y: '46%', size: '10px', dur: '10.5s', delay: '-7s', dx: '80px', opacity: 0.58 },
  { id: 11, kind: 'star', x: '52%', y: '18%', size: '14px', dur: '3.2s', delay: '0s', dx: '0px', opacity: 0.9, color: '#fff8c4' },
  { id: 12, kind: 'star', x: '72%', y: '14%', size: '18px', dur: '4.1s', delay: '-1.2s', dx: '0px', opacity: 0.92, color: '#ffffff' },
  { id: 13, kind: 'star', x: '88%', y: '34%', size: '12px', dur: '3.6s', delay: '-2.1s', dx: '0px', opacity: 0.85, color: '#ffd9e6' },
  { id: 14, kind: 'star', x: '62%', y: '48%', size: '11px', dur: '2.9s', delay: '-0.8s', dx: '0px', opacity: 0.82, color: '#c4f2ff' },
  { id: 15, kind: 'star', x: '44%', y: '56%', size: '13px', dur: '3.8s', delay: '-1.9s', dx: '0px', opacity: 0.8, color: '#ffffff' },
  { id: 16, kind: 'star', x: '8%', y: '22%', size: '12px', dur: '3.4s', delay: '-1.4s', dx: '0px', opacity: 0.78, color: '#ffeaa7' },
];

interface TitleScreenProps {
  scriptReady: boolean;
  hasContinue: boolean;
  saveSlots: (SaveSlot | null)[];
  quickSaveSlot: SaveSlot | null;
  unlockedCgs: string[];
  muted: boolean;
  onStartNewGame: () => void;
  onContinue: () => void;
  onOpenModal: (modal: Exclude<ModalType, null>) => void;
  onToggleMute: () => void;
  onUnlockAudio: () => void;
  onPlayTitleBgm: () => void;
  onUiClick: () => void;
  onUiHover: () => void;
}

export default function TitleScreen({
  scriptReady,
  hasContinue,
  saveSlots,
  quickSaveSlot,
  unlockedCgs,
  muted,
  onStartNewGame,
  onContinue,
  onOpenModal,
  onToggleMute,
  onUnlockAudio,
  onPlayTitleBgm,
  onUiClick,
  onUiHover,
}: TitleScreenProps) {
  const bgUrl = getBackgroundUrl('bg_title_island');
  const [bgError, setBgError] = useState(false);
  const bgmTriggeredRef = useRef(false);

  const totalCgs = getAllCgs().length;
  const unlockedCount = unlockedCgs.length;

  const latestSceneHint = useMemo(() => {
    const candidates: SaveSlot[] = [];
    if (quickSaveSlot) candidates.push(quickSaveSlot);
    for (const s of saveSlots) {
      if (s) candidates.push(s);
    }
    candidates.sort((a, b) => b.savedAt - a.savedAt);
    return candidates[0]?.sceneTitle ?? '';
  }, [quickSaveSlot, saveSlots]);

  useEffect(() => {
    onPlayTitleBgm();
  }, [onPlayTitleBgm]);

  const handleFirstPointer = () => {
    if (bgmTriggeredRef.current) return;
    bgmTriggeredRef.current = true;
    onUnlockAudio();
    onPlayTitleBgm();
  };

  return (
    <section
      className="mc-title-screen"
      data-testid="title-screen"
      aria-label="标题界面"
      onPointerDown={handleFirstPointer}
    >
      <div className="mc-title-bg-fallback" aria-hidden="true" />
      {bgUrl && !bgError && (
        <img
          src={bgUrl}
          alt=""
          className="mc-title-bg-img"
          draggable={false}
          onError={() => setBgError(true)}
        />
      )}

      <div className="mc-title-veil" aria-hidden="true" />

      <div className="mc-title-particles" aria-hidden="true">
        {PARTICLES.map((p) => (
          <span
            key={p.id}
            className={`mc-particle${p.kind === 'star' ? ' is-star' : p.kind === 'petal' ? ' is-petal' : ''}`}
            style={
              {
                '--p-x': p.x,
                '--p-y': p.y,
                '--p-size': p.size,
                '--p-dur': p.dur,
                '--p-delay': p.delay,
                '--p-dx': p.dx,
                '--p-opacity': p.opacity,
                ...(p.color ? { '--p-color': p.color } : {}),
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      <div className="mc-title-content">
        <div className="mc-title-eyebrow">AOMI ACADEMY ISLAND <span>// FILE 01</span></div>

        <div className="mc-title-logo-wrap">
          <div className="mc-title-logo-float">
            <img
              src={assetUrl('ui/logo_mirage_code.svg')}
              alt="MIRAGE☆CODE 幻影暗号＊秘密的放学后"
              className="mc-title-logo"
              draggable={false}
            />
          </div>
        </div>

        <nav className="mc-title-menu" aria-label="主菜单">
          <button
            type="button"
            className="mc-btn mc-menu-item is-primary"
            style={{ '--menu-idx': 0 } as React.CSSProperties}
            data-testid="btn-new-game"
            disabled={!scriptReady}
            onMouseEnter={onUiHover}
            onClick={() => {
              onUnlockAudio();
              onUiClick();
              onStartNewGame();
            }}
          >
            <span className="mc-menu-item-inner">
              <span className="mc-menu-en">NEW GAME</span>
              <span className="mc-menu-sub">{scriptReady ? '从头开始' : '加载中'}</span>
            </span>
          </button>

          <button
            type="button"
            className="mc-btn mc-menu-item"
            style={{ '--menu-idx': 1 } as React.CSSProperties}
            disabled={!hasContinue}
            onMouseEnter={onUiHover}
            onClick={() => {
              onUnlockAudio();
              onUiClick();
              onContinue();
            }}
            title={latestSceneHint || undefined}
          >
            <span className="mc-menu-item-inner">
              <span className="mc-menu-en">CONTINUE</span>
              <span className="mc-menu-sub">
                {hasContinue ? latestSceneHint.split('：')[0] || '继续游戏' : '暂无存档'}
              </span>
            </span>
          </button>

          <button
            type="button"
            className="mc-btn mc-menu-item"
            style={{ '--menu-idx': 2 } as React.CSSProperties}
            onMouseEnter={onUiHover}
            onClick={() => {
              onUiClick();
              onOpenModal('load');
            }}
          >
            <span className="mc-menu-item-inner">
              <span className="mc-menu-en">LOAD</span>
              <span className="mc-menu-sub">读取进度</span>
            </span>
          </button>

          <button
            type="button"
            className="mc-btn mc-menu-item"
            style={{ '--menu-idx': 3 } as React.CSSProperties}
            onMouseEnter={onUiHover}
            onClick={() => {
              onUiClick();
              onOpenModal('gallery');
            }}
          >
            <span className="mc-menu-item-inner">
              <span className="mc-menu-en">CG GALLERY</span>
              <span className="mc-menu-badge">
                {unlockedCount} / {totalCgs}
              </span>
            </span>
          </button>

          <button
            type="button"
            className="mc-btn mc-menu-item"
            style={{ '--menu-idx': 4 } as React.CSSProperties}
            onMouseEnter={onUiHover}
            onClick={() => {
              onUiClick();
              onOpenModal('config');
            }}
          >
            <span className="mc-menu-item-inner">
              <span className="mc-menu-en">CONFIG</span>
              <span className="mc-menu-sub">系统设置</span>
            </span>
          </button>
        </nav>
      </div>

      <footer className="mc-title-footer">
        <div className="mc-glass-panel mc-version-pill">
          <img
            src={assetUrl('ui/badge_whiterook.svg')}
            alt=""
            className="mc-version-badge"
            draggable={false}
          />
          <span>VER 0.1.0 DEMO // WHITE ROOK ARCHIVE</span>
        </div>

        <button
          type="button"
          className="mc-btn mc-icon-btn"
          aria-pressed={muted}
          aria-label={muted ? '取消静音' : '静音'}
          title={muted ? '取消静音' : '静音'}
          onPointerDown={(e) => e.stopPropagation()}
          onMouseEnter={onUiHover}
          onClick={(e) => {
            e.stopPropagation();
            onToggleMute();
          }}
        >
          {muted ? (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              <line x1="23" y1="9" x2="17" y2="15" />
              <line x1="17" y1="9" x2="23" y2="15" />
            </svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11 5L6 9H2v6h4l5 4V5z" />
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
            </svg>
          )}
        </button>
      </footer>
    </section>
  );
}
