import { useEffect, useState } from 'react';
import { getCharacterDisplayInfo } from '../data/loader';
import { VOICE_CHARACTER_IDS, type CharacterId, type GameConfig } from '../engine/types';
import { toPercent } from './uiHelpers';

const PREVIEW_SAMPLE = '「暗号确认完毕，欢迎来到星穹学园的秘密放学后♪」';

interface ConfigModalProps {
  config: GameConfig;
  onUpdateConfig: (partial: Partial<GameConfig>) => void;
  onSetCharVoiceVolume: (charId: CharacterId, volume: number) => void;
  onResetConfig: () => void;
  onClose: () => void;
  onUiClick: () => void;
  onUiHover: () => void;
}

export default function ConfigModal({
  config,
  onUpdateConfig,
  onSetCharVoiceVolume,
  onResetConfig,
  onClose,
  onUiClick,
  onUiHover,
}: ConfigModalProps) {
  const [previewCount, setPreviewCount] = useState<number>(PREVIEW_SAMPLE.length);
  const clampedSpeed = Math.max(20, Math.min(200, config.textSpeedCps || 200));
  const clampedAuto = Math.max(600, Math.min(4000, config.autoDelayMs));

  useEffect(() => {
    const chars = Array.from(PREVIEW_SAMPLE);
    if (clampedSpeed >= 200) {
      setPreviewCount(chars.length);
      return;
    }
    setPreviewCount(0);
    const intervalMs = Math.max(12, Math.round(1000 / clampedSpeed));
    let count = 0;
    const timer = window.setInterval(() => {
      count += 1;
      if (count >= chars.length) {
        setPreviewCount(chars.length);
        window.clearInterval(timer);
      } else {
        setPreviewCount(count);
      }
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [clampedSpeed]);

  const previewText = Array.from(PREVIEW_SAMPLE).slice(0, previewCount).join('');

  return (
    <div
      className="mc-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="系统设置"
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
            <h2 className="mc-modal-title">系统设置</h2>
            <span className="mc-modal-en">CONFIG</span>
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
          <div className="mc-config-grid">
            <div className="mc-config-main">
              <section className="mc-config-section">
                <h3 className="mc-config-heading">文字与阅读</h3>

                <label className="mc-slider-row">
                  <span className="mc-slider-label">
                    <span>文字显示速度</span>
                    <span className="mc-slider-val">
                      {clampedSpeed >= 200 ? '瞬间显示' : `${clampedSpeed} 字/秒`}
                    </span>
                  </span>
                  <input
                    type="range"
                    className="mc-range"
                    min={20}
                    max={200}
                    step={5}
                    value={clampedSpeed}
                    onChange={(e) => onUpdateConfig({ textSpeedCps: Number(e.target.value) })}
                  />
                </label>

                <div className="mc-preview-box" aria-live="off">
                  {previewText}
                </div>

                <label className="mc-slider-row">
                  <span className="mc-slider-label">
                    <span>自动播放间隔</span>
                    <span className="mc-slider-val">{(clampedAuto / 1000).toFixed(1)} 秒</span>
                  </span>
                  <input
                    type="range"
                    className="mc-range"
                    min={600}
                    max={4000}
                    step={100}
                    value={clampedAuto}
                    onChange={(e) => onUpdateConfig({ autoDelayMs: Number(e.target.value) })}
                  />
                </label>

                <div className="mc-toggle-row">
                  <span>跳过未读文本</span>
                  <button
                    type="button"
                    className="mc-btn"
                    style={{ minHeight: 34, padding: '4px 16px', fontSize: 13 }}
                    aria-pressed={config.skipUnread}
                    onMouseEnter={onUiHover}
                    onClick={() => {
                      onUiClick();
                      onUpdateConfig({ skipUnread: !config.skipUnread });
                    }}
                  >
                    {config.skipUnread ? '已开启' : '已关闭'}
                  </button>
                </div>
              </section>

              <section className="mc-config-section">
                <h3 className="mc-config-heading">
                  <span>音频音量</span>
                  <button
                    type="button"
                    className="mc-btn"
                    style={{ minHeight: 30, padding: '2px 12px', fontSize: 12 }}
                    aria-pressed={config.muted}
                    onMouseEnter={onUiHover}
                    onClick={() => onUpdateConfig({ muted: !config.muted })}
                  >
                    {config.muted ? '已静音' : '静音'}
                  </button>
                </h3>

                <label className="mc-slider-row">
                  <span className="mc-slider-label">
                    <span>主音量</span>
                    <span className="mc-slider-val">{toPercent(config.masterVolume)}</span>
                  </span>
                  <input
                    type="range"
                    className="mc-range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={config.masterVolume}
                    onChange={(e) => onUpdateConfig({ masterVolume: Number(e.target.value) })}
                  />
                </label>

                <label className="mc-slider-row">
                  <span className="mc-slider-label">
                    <span>BGM 背景音乐</span>
                    <span className="mc-slider-val">{toPercent(config.bgmVolume)}</span>
                  </span>
                  <input
                    type="range"
                    className="mc-range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={config.bgmVolume}
                    onChange={(e) => onUpdateConfig({ bgmVolume: Number(e.target.value) })}
                  />
                </label>

                <label className="mc-slider-row">
                  <span className="mc-slider-label">
                    <span>SE 音效</span>
                    <span className="mc-slider-val">{toPercent(config.seVolume)}</span>
                  </span>
                  <input
                    type="range"
                    className="mc-range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={config.seVolume}
                    onChange={(e) => onUpdateConfig({ seVolume: Number(e.target.value) })}
                  />
                </label>

                <label className="mc-slider-row">
                  <span className="mc-slider-label">
                    <span>总语音</span>
                    <span className="mc-slider-val">{toPercent(config.voiceVolume)}</span>
                  </span>
                  <input
                    type="range"
                    className="mc-range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={config.voiceVolume}
                    onChange={(e) => onUpdateConfig({ voiceVolume: Number(e.target.value) })}
                  />
                </label>
              </section>
            </div>

            <section className="mc-config-section">
              <h3 className="mc-config-heading">角色独立语音音量</h3>
              {VOICE_CHARACTER_IDS.map((charId) => {
                const info = getCharacterDisplayInfo(charId);
                const vol = config.charVoiceVolumes[charId] ?? 1;
                return (
                  <label key={charId} className="mc-slider-row">
                    <span className="mc-slider-label">
                      <span className="mc-slider-name">
                        <span
                          className="mc-char-dot"
                          style={{ '--dot-color': info.themeColor } as React.CSSProperties}
                        />
                        <span>{info.name}</span>
                        {info.codename && (
                          <span className="mc-slider-val" style={{ fontSize: 11 }}>
                            {info.codename}
                          </span>
                        )}
                      </span>
                      <span className="mc-slider-val">{toPercent(vol)}</span>
                    </span>
                    <input
                      type="range"
                      className="mc-range"
                      style={{ '--range-color': info.themeColor } as React.CSSProperties}
                      min={0}
                      max={1}
                      step={0.05}
                      value={vol}
                      onChange={(e) => onSetCharVoiceVolume(charId, Number(e.target.value))}
                    />
                  </label>
                );
              })}

              <div className="mc-config-foot" style={{ marginTop: 'auto' }}>
                <button
                  type="button"
                  className="mc-btn"
                  onMouseEnter={onUiHover}
                  onClick={() => {
                    onUiClick();
                    onResetConfig();
                  }}
                >
                  恢复默认设置
                </button>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
