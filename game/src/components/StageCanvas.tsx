import { useEffect, useRef, useState } from 'react';
import { getBackgroundMeta, getBackgroundUrl, getCgMeta, getCgUrl } from '../data/loader';
import type { BgState, CgState, HudMode } from '../engine/types';
import { getBgFallback, getCgFallbackBg } from './uiHelpers';

interface BgSlotProps {
  bg: BgState;
  hudMode: HudMode;
  entering: boolean;
}

function BgSlot({ bg, hudMode, entering }: BgSlotProps) {
  const url = getBackgroundUrl(bg.id);
  const meta = bg.id ? getBackgroundMeta(bg.id) : undefined;
  const [erroredUrl, setErroredUrl] = useState<string | null>(null);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);

  const hasError = !url || erroredUrl === url;
  const isLoaded = Boolean(url && loadedUrl === url && !hasError);
  const fallback = getBgFallback(bg.id, hudMode);
  const filterClass = bg.filter !== 'none' ? `filter-${bg.filter}` : '';

  return (
    <div
      className={`mc-bg-slot${entering ? ' is-entering' : ''}`}
      style={{ '--mc-bg-fade': `${Math.max(0, bg.fade)}ms` } as React.CSSProperties}
    >
      {!isLoaded && (
        <div
          className={`mc-bg-fallback ${fallback.isNight ? 'is-night' : ''} ${filterClass}`}
          style={{ background: fallback.background }}
        >
          {hasError && meta && <span className="mc-bg-fallback-tag">{meta.name}</span>}
        </div>
      )}
      {url && !hasError && (
        <img
          src={url}
          alt={meta?.name ?? ''}
          className={`mc-bg-media ${filterClass}`}
          style={{ opacity: isLoaded ? 1 : 0 }}
          draggable={false}
          onLoad={() => setLoadedUrl(url)}
          onError={() => setErroredUrl(url)}
        />
      )}
      {bg.filter === 'hologram' && <div className="mc-bg-hologram-tint" />}
    </div>
  );
}

interface CgSlotProps {
  cg: CgState;
  exiting?: boolean;
}

function CgSlot({ cg, exiting = false }: CgSlotProps) {
  const url = getCgUrl(cg.id);
  const meta = cg.id ? getCgMeta(cg.id) : undefined;
  const [erroredUrl, setErroredUrl] = useState<string | null>(null);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);

  if (!cg.id) return null;

  const hasError = !url || erroredUrl === url;
  const isLoaded = Boolean(url && loadedUrl === url && !hasError);
  const transClass = exiting ? 'is-exiting' : `trans-${cg.transition}`;

  return (
    <div
      className={`mc-cg-slot ${transClass}`}
      style={
        {
          '--mc-cg-dur': `${Math.max(120, cg.duration)}ms`,
          '--mc-cg-zoom': cg.zoom || 1,
        } as React.CSSProperties
      }
    >
      {!isLoaded && (
        <div className="mc-cg-fallback" style={{ background: getCgFallbackBg(cg.id) }}>
          <div className="mc-cg-fallback-slit" />
          <div className="mc-cg-fallback-card">
            <span className="mc-cg-fallback-badge">EVENT CG // {cg.id.toUpperCase()}</span>
            <span className="mc-cg-fallback-title">{meta?.name ?? cg.id}</span>
          </div>
        </div>
      )}
      {url && !hasError && (
        <img
          src={url}
          alt={meta?.name ?? cg.id}
          className="mc-cg-img"
          style={{ opacity: isLoaded ? 1 : 0 }}
          draggable={false}
          onLoad={() => setLoadedUrl(url)}
          onError={() => setErroredUrl(url)}
        />
      )}
    </div>
  );
}

interface StageCanvasProps {
  bg: BgState;
  cg: CgState;
  hudMode: HudMode;
  children?: React.ReactNode;
}

export default function StageCanvas({ bg, cg, hudMode, children }: StageCanvasProps) {
  const [prevBg, setPrevBg] = useState<BgState | null>(null);
  const lastBgRef = useRef<BgState>(bg);

  useEffect(() => {
    const prev = lastBgRef.current;
    if (prev.key !== bg.key && (prev.id !== bg.id || prev.filter !== bg.filter)) {
      setPrevBg(prev);
      lastBgRef.current = bg;
      const timer = window.setTimeout(() => {
        setPrevBg(null);
      }, Math.max(bg.fade + 80, 120));
      return () => window.clearTimeout(timer);
    }
    lastBgRef.current = bg;
  }, [bg]);

  const [prevCg, setPrevCg] = useState<CgState | null>(null);
  const lastCgRef = useRef<CgState>(cg);

  useEffect(() => {
    const prev = lastCgRef.current;
    if (prev.key !== cg.key && prev.id !== cg.id) {
      if (prev.id) {
        setPrevCg(prev);
        const timer = window.setTimeout(() => {
          setPrevCg(null);
        }, Math.max((cg.id ? cg.duration : 440) + 80, 160));
        lastCgRef.current = cg;
        return () => window.clearTimeout(timer);
      }
      setPrevCg(null);
    }
    lastCgRef.current = cg;
  }, [cg]);

  const showCgLayer = Boolean(cg.id || prevCg?.id);

  return (
    <>
      <div className="mc-bg-layer" aria-hidden="true">
        {prevBg && <BgSlot key={`bg-prev-${prevBg.key}`} bg={prevBg} hudMode={hudMode} entering={false} />}
        <BgSlot
          key={`bg-curr-${bg.key}`}
          bg={bg}
          hudMode={hudMode}
          entering={Boolean(prevBg && bg.fade > 0)}
        />
      </div>

      {children}

      {showCgLayer && (
        <div className="mc-cg-layer" aria-hidden="true">
          {prevCg?.id && (
            <CgSlot
              key={`cg-prev-${prevCg.key}`}
              cg={prevCg}
              exiting={!cg.id}
            />
          )}
          {cg.id && <CgSlot key={`cg-curr-${cg.key}`} cg={cg} />}
        </div>
      )}
    </>
  );
}
