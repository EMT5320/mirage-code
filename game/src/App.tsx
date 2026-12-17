import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import BacklogModal from './components/BacklogModal';
import CharacterLayer from './components/CharacterLayer';
import ChoicePanel from './components/ChoicePanel';
import CommsOverlay from './components/CommsOverlay';
import ConfigModal from './components/ConfigModal';
import DialogueBox from './components/DialogueBox';
import EndingScreen from './components/EndingScreen';
import GalleryModal from './components/GalleryModal';
import HudLayer from './components/HudLayer';
import SaveLoadModal from './components/SaveLoadModal';
import StageCanvas from './components/StageCanvas';
import TitleScreen from './components/TitleScreen';
import { STAGE_HEIGHT, STAGE_WIDTH } from './components/uiHelpers';
import { useGameEngine } from './engine/gameStore';

function computeScale(width: number, height: number): number {
  if (width <= 0 || height <= 0) return 1;
  return Math.min(width / STAGE_WIDTH, height / STAGE_HEIGHT);
}

export default function App() {
  const {
    screen,
    stage,
    hudMessages,
    toasts,
    activeEffect,
    isTyping,
    displayedText,
    autoMode,
    skipMode,
    ctrlSkipping,
    uiHidden,
    activeModal,
    config,
    unlockedCgs,
    saveSlots,
    quickSaveSlot,
    hasContinue,
    scriptReady,
    startNewGame,
    continueGame,
    jumpToScene,
    advance,
    selectChoice,
    toggleAuto,
    toggleSkip,
    setUiHidden,
    openModal,
    closeModal,
    returnToTitle,
    updateConfig,
    setCharVoiceVolume,
    resetConfig,
    saveToSlot,
    loadFromSlot,
    deleteSlot,
    quickSave,
    quickLoad,
    dismissHudMessage,
    dismissToast,
    replayVoice,
    unlockAudio,
    playTitleBgm,
    playUiClick,
    playUiHover,
  } = useGameEngine();

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<HTMLDivElement | null>(null);
  const [confirmTitle, setConfirmTitle] = useState(false);
  const [scale, setScale] = useState<number>(() =>
    typeof window !== 'undefined' ? computeScale(window.innerWidth, window.innerHeight) : 1,
  );

  useEffect(() => {
    const el = viewportRef.current;
    const update = () => {
      if (el) {
        const rect = el.getBoundingClientRect();
        setScale(computeScale(rect.width, rect.height));
      } else {
        setScale(computeScale(window.innerWidth, window.innerHeight));
      }
    };
    update();

    if (typeof ResizeObserver !== 'undefined' && el) {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      window.addEventListener('resize', update);
      return () => {
        ro.disconnect();
        window.removeEventListener('resize', update);
      };
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  // 重新触发镜头震动动画而不卸载舞台节点
  const isShake = activeEffect?.type === 'shake';
  const isShakeHeavy = activeEffect?.type === 'shake_heavy';
  useLayoutEffect(() => {
    const el = cameraRef.current;
    if (!el || (!isShake && !isShakeHeavy)) return;
    el.style.animation = 'none';
    void el.offsetHeight;
    el.style.animation = '';
  }, [activeEffect?.key, isShake, isShakeHeavy]);

  useEffect(() => {
    if (screen !== 'playing' && confirmTitle) {
      setConfirmTitle(false);
    }
  }, [screen, confirmTitle]);

  useEffect(() => {
    if (!confirmTitle) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setConfirmTitle(false);
      }
    };
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [confirmTitle]);

  const effectiveHudMode = screen === 'playing' ? stage.hudMode : 'normal';
  const hasChoices = Boolean(stage.choices && stage.choices.length > 0);
  const canClickStage = screen === 'playing' && activeModal === null && !confirmTitle && !hasChoices;

  return (
    <div ref={viewportRef} className="mc-viewport" data-outer-mode={effectiveHudMode}>
      <main
        className="mc-stage"
        data-hud-mode={effectiveHudMode}
        data-cg-active={screen === 'playing' && stage.cg.id !== null}
        style={{ '--mc-stage-scale': scale } as React.CSSProperties}
      >
        <div
          ref={cameraRef}
          className={`mc-stage-camera${canClickStage ? ' is-playing' : ''}${
            isShake ? ' is-shake' : isShakeHeavy ? ' is-shake-heavy' : ''
          }`}
          style={
            activeEffect && (isShake || isShakeHeavy)
              ? ({ '--mc-shake-dur': `${Math.max(160, activeEffect.duration)}ms` } as React.CSSProperties)
              : undefined
          }
          onClick={() => {
            if (canClickStage) {
              advance();
            }
          }}
        >
          {screen === 'title' && (
            <TitleScreen
              scriptReady={scriptReady}
              hasContinue={hasContinue}
              saveSlots={saveSlots}
              quickSaveSlot={quickSaveSlot}
              unlockedCgs={unlockedCgs}
              muted={config.muted}
              onStartNewGame={() => startNewGame()}
              onContinue={continueGame}
              onOpenModal={openModal}
              onToggleMute={() => updateConfig({ muted: !config.muted })}
              onUnlockAudio={unlockAudio}
              onPlayTitleBgm={playTitleBgm}
              onUiClick={playUiClick}
              onUiHover={playUiHover}
            />
          )}

          {screen === 'playing' && (
            <>
              <StageCanvas bg={stage.bg} cg={stage.cg} hudMode={stage.hudMode}>
                <CharacterLayer
                  characters={stage.characters}
                  currentDialogue={stage.currentDialogue}
                  hasActiveCg={Boolean(stage.cg.id)}
                />
              </StageCanvas>

              <CommsOverlay
                comms={stage.comms}
                currentDialogue={stage.currentDialogue}
                uiHidden={uiHidden}
              />

              <DialogueBox
                dialogue={stage.currentDialogue}
                displayedText={displayedText}
                isTyping={isTyping}
                hasChoices={hasChoices}
                autoMode={autoMode}
                skipMode={skipMode}
                ctrlSkipping={ctrlSkipping}
                uiHidden={uiHidden}
                onAdvance={advance}
                onQuickSave={quickSave}
                onQuickLoad={quickLoad}
                onOpenModal={openModal}
                onToggleAuto={toggleAuto}
                onToggleSkip={toggleSkip}
                onHideUi={() => setUiHidden(true)}
                onRequestTitle={() => setConfirmTitle(true)}
                onUiClick={playUiClick}
                onUiHover={playUiHover}
              />

              {stage.choices && stage.choices.length > 0 && !uiHidden && (
                <ChoicePanel
                  choices={stage.choices}
                  onSelect={selectChoice}
                  onUiHover={playUiHover}
                />
              )}
            </>
          )}

          {screen === 'ending' && (
            <EndingScreen
              ending={stage.ending}
              affection={stage.variables.affection}
              unlockedCgs={unlockedCgs}
              onReturnToTitle={returnToTitle}
              onReplayChoice={() => jumpToScene('act3_math')}
              onOpenModal={openModal}
              onUiClick={playUiClick}
              onUiHover={playUiHover}
            />
          )}

          <HudLayer
            showStageChrome={screen === 'playing'}
            hudMode={stage.hudMode}
            chapter={stage.chapter}
            sceneTitle={stage.sceneTitle}
            autoMode={autoMode}
            skipMode={skipMode}
            ctrlSkipping={ctrlSkipping}
            uiHidden={uiHidden}
            hudMessages={hudMessages}
            toasts={toasts}
            activeEffect={activeEffect}
            onDismissHudMessage={dismissHudMessage}
            onDismissToast={dismissToast}
          />
        </div>

        {activeModal === 'backlog' && (
          <BacklogModal
            entries={stage.backlog}
            onClose={closeModal}
            onReplayVoice={replayVoice}
            onUiClick={playUiClick}
            onUiHover={playUiHover}
          />
        )}

        {(activeModal === 'save' || activeModal === 'load') && (
          <SaveLoadModal
            mode={activeModal}
            saveSlots={saveSlots}
            quickSaveSlot={quickSaveSlot}
            onSave={saveToSlot}
            onLoad={loadFromSlot}
            onDelete={deleteSlot}
            onQuickSave={quickSave}
            onQuickLoad={quickLoad}
            onClose={closeModal}
            onUiClick={playUiClick}
            onUiHover={playUiHover}
          />
        )}

        {activeModal === 'config' && (
          <ConfigModal
            config={config}
            onUpdateConfig={updateConfig}
            onSetCharVoiceVolume={setCharVoiceVolume}
            onResetConfig={resetConfig}
            onClose={closeModal}
            onUiClick={playUiClick}
            onUiHover={playUiHover}
          />
        )}

        {activeModal === 'gallery' && (
          <GalleryModal
            unlockedCgs={unlockedCgs}
            onClose={closeModal}
            onUiClick={playUiClick}
            onUiHover={playUiHover}
          />
        )}

        {confirmTitle && (
          <div
            className="mc-confirm-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="返回标题确认"
            onClick={(e) => {
              e.stopPropagation();
              if (e.target === e.currentTarget) {
                playUiClick();
                setConfirmTitle(false);
              }
            }}
          >
            <div className="mc-glass-panel mc-confirm-box" onClick={(e) => e.stopPropagation()}>
              <h2 className="mc-confirm-title">返回标题界面？</h2>
              <p className="mc-confirm-desc">当前未保存的剧情进度将会丢失，确认返回吗？</p>
              <div className="mc-confirm-actions">
                <button
                  type="button"
                  className="mc-btn"
                  onMouseEnter={playUiHover}
                  onClick={() => {
                    playUiClick();
                    setConfirmTitle(false);
                  }}
                >
                  继续游玩
                </button>
                <button
                  type="button"
                  className="mc-btn mc-btn-primary"
                  onMouseEnter={playUiHover}
                  onClick={() => {
                    playUiClick();
                    setConfirmTitle(false);
                    returnToTitle();
                  }}
                >
                  返回标题
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
