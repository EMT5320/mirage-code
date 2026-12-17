import { useEffect, useSyncExternalStore } from 'react';
import {
  getCharacterDisplayInfo,
  getCompiledScript,
  getDefaultExpr,
  getDefaultOutfit,
} from '../data/loader';
import { audioManager } from './audioManager';
import {
  cloneData,
  DEFAULT_CONFIG,
  deleteManualSlot,
  getLatestSaveSlot,
  loadAllManualSlots,
  loadGlobalProgress,
  loadManualSlot,
  loadQuickSave,
  normalizeConfig,
  saveGlobalProgress,
  saveManualSlot,
  saveQuickSave,
} from './saveManager';
import type {
  ActiveEffect,
  BacklogEntry,
  CharacterId,
  CompiledScript,
  DialogueEntry,
  GameConfig,
  GameEngineState,
  HudMessage,
  ModalType,
  SaveSlot,
  ScreenState,
  StageSnapshot,
  ToastItem,
  ToastType,
  VarMutation,
} from './types';

const MAX_STEPS_PER_BATCH = 200;
const MAX_BACKLOG_ENTRIES = 200;
const MAX_HUD_MESSAGES = 3;
const HUD_MESSAGE_TTL_MS = 4500;
const TOAST_TTL_MS = 2800;
const SKIP_INTERVAL_MS = 65;

function createEmptyStage(): StageSnapshot {
  return {
    sceneId: '',
    sceneTitle: '',
    chapter: '',
    pc: 0,
    nodeId: '',
    bg: { id: null, fade: 600, filter: 'none', key: 0 },
    cg: { id: null, transition: 'fade', duration: 600, zoom: 1.0, key: 0 },
    hudMode: 'normal',
    bgm: { id: null, volume: 1.0 },
    loopingSe: [],
    characters: {},
    comms: { left: null, right: null },
    variables: { affection: {}, flags: {} },
    currentDialogue: null,
    choices: null,
    backlog: [],
    ending: null,
    pendingVoice: null,
  };
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return false;
}

function isInteractiveButton(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(target.closest('button, a[href], [role="button"]'));
}

export class GameEngine {
  private script: CompiledScript;
  private listeners = new Set<() => void>();

  private screen: ScreenState = 'title';
  private stage: StageSnapshot = createEmptyStage();
  private hudMessages: HudMessage[] = [];
  private toasts: ToastItem[] = [];
  private activeEffect: ActiveEffect | null = null;
  private isTyping = false;
  private isWaiting = false;
  private displayedText = '';
  private autoMode = false;
  private skipMode = false;
  private ctrlSkipping = false;
  private uiHidden = false;
  private activeModal: ModalType = null;

  private config: GameConfig = DEFAULT_CONFIG;
  private unlockedCgs: string[] = [];
  private readNodeSet = new Set<string>();
  private saveSlots: (SaveSlot | null)[] = [];
  private quickSaveSlot: SaveSlot | null = null;

  private effectSeq = 0;
  private uidSeq = 0;

  private typingRaf: number | null = null;
  private typingChars: string[] = [];
  private typingFullText = '';
  private typingStartAt = 0;
  private typingShownCount = 0;

  private waitTimer: number | null = null;
  private autoTimer: number | null = null;
  private skipTimer: number | null = null;
  private persistTimer: number | null = null;
  private effectTimer: number | null = null;
  private hudTimers = new Map<string, number>();
  private toastTimers = new Map<string, number>();

  private snapshotCache: GameEngineState;
  private inputRefCount = 0;
  private inputAttached = false;

  constructor(script?: CompiledScript) {
    this.script = script ?? getCompiledScript();
    const global = loadGlobalProgress();
    this.config = global.config;
    this.unlockedCgs = global.unlockedCgs;
    this.readNodeSet = new Set(global.readNodeIds);
    this.saveSlots = loadAllManualSlots();
    this.quickSaveSlot = loadQuickSave();

    audioManager.applyConfig(this.config);
    this.snapshotCache = this.buildState();
  }

  public getScript(): CompiledScript {
    return this.script;
  }

  public subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  public getSnapshot = (): GameEngineState => this.snapshotCache;

  private buildState(): GameEngineState {
    const hasContinue =
      this.quickSaveSlot !== null || this.saveSlots.some((s) => s !== null);
    return {
      screen: this.screen,
      stage: this.stage,
      hudMessages: this.hudMessages,
      toasts: this.toasts,
      activeEffect: this.activeEffect,
      isTyping: this.isTyping,
      isWaiting: this.isWaiting,
      displayedText: this.displayedText,
      autoMode: this.autoMode,
      skipMode: this.skipMode,
      ctrlSkipping: this.ctrlSkipping,
      uiHidden: this.uiHidden,
      activeModal: this.activeModal,
      config: this.config,
      unlockedCgs: this.unlockedCgs,
      saveSlots: this.saveSlots,
      quickSaveSlot: this.quickSaveSlot,
      hasContinue,
      scriptReady: this.script.instructions.length > 0,
      scriptIssues: this.script.issues,
    };
  }

  private emit(): void {
    this.snapshotCache = this.buildState();
    for (const listener of this.listeners) {
      listener();
    }
  }

  private nextUid(prefix: string): string {
    return `${prefix}_${Date.now().toString(36)}_${++this.uidSeq}`;
  }

  private schedulePersistGlobal(immediate = false): void {
    if (this.persistTimer !== null) {
      window.clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    const flush = () => {
      saveGlobalProgress({
        unlockedCgs: this.unlockedCgs,
        readNodeIds: Array.from(this.readNodeSet),
        config: this.config,
      });
    };
    if (immediate) {
      flush();
    } else {
      this.persistTimer = window.setTimeout(flush, 250);
    }
  }

  private clearTyping(): void {
    if (this.typingRaf !== null) {
      window.cancelAnimationFrame(this.typingRaf);
      this.typingRaf = null;
    }
  }

  private clearPlaybackTimers(): void {
    this.clearTyping();
    if (this.waitTimer !== null) {
      window.clearTimeout(this.waitTimer);
      this.waitTimer = null;
    }
    if (this.autoTimer !== null) {
      window.clearTimeout(this.autoTimer);
      this.autoTimer = null;
    }
    if (this.skipTimer !== null) {
      window.clearTimeout(this.skipTimer);
      this.skipTimer = null;
    }
  }

  private clearTransientOverlays(): void {
    for (const timer of this.hudTimers.values()) window.clearTimeout(timer);
    this.hudTimers.clear();
    for (const timer of this.toastTimers.values()) window.clearTimeout(timer);
    this.toastTimers.clear();
    if (this.effectTimer !== null) {
      window.clearTimeout(this.effectTimer);
      this.effectTimer = null;
    }
    this.hudMessages = [];
    this.toasts = [];
    this.activeEffect = null;
  }

  private isSkipRequested(): boolean {
    return this.skipMode || this.ctrlSkipping;
  }

  private canSkipCurrent(): boolean {
    if (!this.isSkipRequested()) return false;
    if (this.screen !== 'playing') return false;
    if (this.activeModal !== null || this.uiHidden) return false;
    if (this.stage.choices !== null) return false;
    if (this.config.skipUnread) return true;
    const dlg = this.stage.currentDialogue;
    return dlg ? dlg.isRead : true;
  }

  private startTypewriter(text: string): void {
    this.clearTyping();
    this.typingFullText = text;
    this.typingChars = Array.from(text);

    const instant =
      this.typingChars.length === 0 ||
      this.config.textSpeedCps <= 0 ||
      this.config.textSpeedCps >= 200 ||
      this.canSkipCurrent();

    if (instant) {
      this.displayedText = text;
      this.isTyping = false;
      this.typingShownCount = this.typingChars.length;
      this.onLineTypingFinished();
      return;
    }

    this.displayedText = '';
    this.isTyping = true;
    this.typingShownCount = 0;
    this.typingStartAt = performance.now();

    const step = (now: number) => {
      if (!this.isTyping) return;
      const elapsed = Math.max(0, now - this.typingStartAt);
      const targetCount = Math.min(
        this.typingChars.length,
        Math.max(1, Math.floor((elapsed * this.config.textSpeedCps) / 1000)),
      );
      if (targetCount !== this.typingShownCount) {
        this.typingShownCount = targetCount;
        this.displayedText = this.typingChars.slice(0, targetCount).join('');
        if (targetCount >= this.typingChars.length) {
          this.isTyping = false;
          this.typingRaf = null;
          this.onLineTypingFinished();
          this.emit();
          return;
        }
        this.emit();
      }
      this.typingRaf = window.requestAnimationFrame(step);
    };

    this.typingRaf = window.requestAnimationFrame(step);
  }

  public finishTyping = (): void => {
    if (!this.isTyping) return;
    this.clearTyping();
    this.displayedText = this.typingFullText;
    this.typingShownCount = this.typingChars.length;
    this.isTyping = false;
    this.onLineTypingFinished();
    this.emit();
  };

  private onLineTypingFinished(): void {
    if (this.screen !== 'playing' || this.activeModal !== null || this.uiHidden) {
      return;
    }
    if (this.stage.choices !== null) return;

    if (this.isSkipRequested()) {
      if (this.canSkipCurrent()) {
        this.scheduleSkip();
      } else if (this.skipMode) {
        this.skipMode = false;
        this.pushToast({ text: '已到达未读剧情', type: 'info' });
      }
      return;
    }

    if (this.autoMode) {
      this.scheduleAuto();
    }
  }

  private scheduleAuto(): void {
    if (this.autoTimer !== null) window.clearTimeout(this.autoTimer);
    const len = this.typingChars.length;
    const delay = Math.round(
      this.config.autoDelayMs + Math.min(len * 28, 2600),
    );
    this.autoTimer = window.setTimeout(() => {
      this.autoTimer = null;
      if (
        this.autoMode &&
        this.screen === 'playing' &&
        this.activeModal === null &&
        !this.uiHidden &&
        !this.isTyping &&
        !this.isWaiting &&
        this.stage.choices === null
      ) {
        audioManager.stopVoice();
        this.stepFrom(this.stage.pc + 1);
      }
    }, delay);
  }

  private scheduleSkip(): void {
    if (this.skipTimer !== null) window.clearTimeout(this.skipTimer);
    this.skipTimer = window.setTimeout(() => {
      this.skipTimer = null;
      if (!this.canSkipCurrent()) {
        if (this.skipMode) {
          this.skipMode = false;
          this.emit();
        }
        return;
      }
      if (this.isTyping) {
        this.finishTyping();
        return;
      }
      if (this.isWaiting) {
        if (this.waitTimer !== null) {
          window.clearTimeout(this.waitTimer);
          this.waitTimer = null;
        }
        this.isWaiting = false;
        this.stepFrom(this.stage.pc);
        return;
      }
      audioManager.stopVoice();
      this.stepFrom(this.stage.pc + 1);
    }, SKIP_INTERVAL_MS);
  }

  private pushHudMessage(msg: Omit<HudMessage, 'id' | 'createdAt'>): void {
    const item: HudMessage = {
      ...msg,
      id: this.nextUid('hud'),
      createdAt: Date.now(),
    };
    const next = [...this.hudMessages, item];
    while (next.length > MAX_HUD_MESSAGES) {
      const removed = next.shift();
      if (removed) {
        const t = this.hudTimers.get(removed.id);
        if (t !== undefined) window.clearTimeout(t);
        this.hudTimers.delete(removed.id);
      }
    }
    this.hudMessages = next;
    const timer = window.setTimeout(() => {
      this.dismissHudMessage(item.id);
    }, HUD_MESSAGE_TTL_MS);
    this.hudTimers.set(item.id, timer);
  }

  public dismissHudMessage = (id: string): void => {
    const timer = this.hudTimers.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      this.hudTimers.delete(id);
    }
    const next = this.hudMessages.filter((m) => m.id !== id);
    if (next.length !== this.hudMessages.length) {
      this.hudMessages = next;
      this.emit();
    }
  };

  private pushToast(opts: {
    text: string;
    type: ToastType;
    accent?: string;
    charId?: string;
    delta?: number;
  }): void {
    const item: ToastItem = {
      id: this.nextUid('toast'),
      text: opts.text,
      type: opts.type,
      accent: opts.accent,
      charId: opts.charId,
      delta: opts.delta,
      createdAt: Date.now(),
    };
    this.toasts = [...this.toasts.slice(-3), item];
    const timer = window.setTimeout(() => {
      this.dismissToast(item.id);
    }, TOAST_TTL_MS);
    this.toastTimers.set(item.id, timer);
  }

  public dismissToast = (id: string): void => {
    const timer = this.toastTimers.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      this.toastTimers.delete(id);
    }
    const next = this.toasts.filter((t) => t.id !== id);
    if (next.length !== this.toasts.length) {
      this.toasts = next;
      this.emit();
    }
  };

  private unlockCg(cgId: string): void {
    if (this.unlockedCgs.includes(cgId)) return;
    this.unlockedCgs = [...this.unlockedCgs, cgId];
    this.schedulePersistGlobal(true);
    this.pushToast({ text: '已解锁新事件 CG', type: 'unlock' });
  }

  private applyMutation(mutation: VarMutation, allowSound: boolean): void {
    const { key, op, value } = mutation;
    if (key.startsWith('affection.')) {
      const charId = key.slice('affection.'.length);
      const prev = Number(this.stage.variables.affection[charId] ?? 0);
      const operand = Number(value);
      if (!Number.isFinite(operand)) return;
      let next = prev;
      if (op === '=') next = operand;
      else if (op === '+=') next = prev + operand;
      else if (op === '-=') next = prev - operand;

      this.stage = {
        ...this.stage,
        variables: {
          ...this.stage.variables,
          affection: { ...this.stage.variables.affection, [charId]: next },
        },
      };

      const delta = next - prev;
      if (delta > 0) {
        const info = getCharacterDisplayInfo(charId);
        this.pushToast({
          text: `${info.name} 好感度 +${delta}`,
          type: 'affection',
          accent: info.themeColor,
          charId,
          delta,
        });
        if (allowSound) {
          audioManager.playSe('se_affection', { volume: 0.72 });
        }
      }
      return;
    }

    const flagKey = key.startsWith('flag.') ? key.slice('flag.'.length) : key;
    const prev = this.stage.variables.flags[flagKey];
    let next = value;
    if (op === '+=' || op === '-=') {
      const prevNum = typeof prev === 'number' ? prev : Number(prev ?? 0);
      const delta = Number(value);
      if (Number.isFinite(prevNum) && Number.isFinite(delta)) {
        next = op === '+=' ? prevNum + delta : prevNum - delta;
      }
    }
    this.stage = {
      ...this.stage,
      variables: {
        ...this.stage.variables,
        flags: { ...this.stage.variables.flags, [flagKey]: next },
      },
    };
  }

  private stepFrom(startPc: number): void {
    const instructions = this.script.instructions;
    let pc = startPc;
    let steps = 0;

    if (this.autoTimer !== null) {
      window.clearTimeout(this.autoTimer);
      this.autoTimer = null;
    }
    if (this.skipTimer !== null) {
      window.clearTimeout(this.skipTimer);
      this.skipTimer = null;
    }

    // Clone mutable stage top-level once per batch for crisp React immutability
    let nextStage: StageSnapshot = { ...this.stage };
    const skippingNow = this.isSkipRequested() && this.config.skipUnread;

    while (steps < MAX_STEPS_PER_BATCH) {
      steps++;
      if (pc < 0 || pc >= instructions.length) {
        nextStage = {
          ...nextStage,
          pc: instructions.length,
          choices: null,
          loopingSe: [],
          ending: {
            title: 'DEMO COMPLETE',
            subtitle: '感谢游玩《MIRAGE☆CODE》Demo！',
          },
        };
        this.stage = nextStage;
        this.screen = 'ending';
        this.autoMode = false;
        this.skipMode = false;
        this.uiHidden = false;
        this.isWaiting = false;
        audioManager.stopAllSe();
        audioManager.stopVoice();
        this.emit();
        return;
      }

      const inst = instructions[pc];
      nextStage.nodeId = inst.nodeId;

      switch (inst.type) {
        case 'scene': {
          if (inst.id !== nextStage.sceneId && this.hudMessages.length > 0) {
            for (const timer of this.hudTimers.values()) window.clearTimeout(timer);
            this.hudTimers.clear();
            this.hudMessages = [];
          }
          nextStage.sceneId = inst.id;
          nextStage.sceneTitle = inst.title;
          if (inst.chapter !== undefined) {
            nextStage.chapter = inst.chapter;
          }
          pc++;
          break;
        }

        case 'bg': {
          nextStage.bg = {
            id: inst.id,
            fade: inst.fade,
            filter: inst.filter,
            key: nextStage.bg.key + 1,
          };
          if (!inst.keepCg && nextStage.cg.id !== null) {
            nextStage.cg = {
              ...nextStage.cg,
              id: null,
              key: nextStage.cg.key + 1,
            };
          }
          pc++;
          break;
        }

        case 'cg': {
          nextStage.cg = {
            id: inst.id,
            transition: inst.transition,
            duration: inst.duration,
            zoom: inst.zoom,
            key: nextStage.cg.key + 1,
          };
          if (inst.id) {
            this.stage = nextStage;
            this.unlockCg(inst.id);
          }
          pc++;
          break;
        }

        case 'char': {
          const existing = nextStage.characters[inst.id];
          const wasVisible = Boolean(existing?.visible);
          const outfit =
            inst.outfit ??
            (wasVisible && existing ? existing.outfit : getDefaultOutfit(inst.id));
          const sameOutfit = wasVisible && existing && existing.outfit === outfit;
          const expr =
            inst.expr ??
            (sameOutfit && existing ? existing.expr : getDefaultExpr(inst.id, outfit));
          const pos =
            inst.pos ?? (wasVisible && existing ? existing.pos : 'center');
          const scale =
            inst.scale ?? (wasVisible && existing ? existing.scale : 1.0);
          const fx =
            inst.fx ?? (wasVisible && existing ? existing.fx : 'none');
          const animKey =
            inst.anim !== 'none' || !wasVisible
              ? (existing?.animKey ?? 0) + 1
              : (existing?.animKey ?? 0);

          nextStage.characters = {
            ...nextStage.characters,
            [inst.id]: {
              id: inst.id,
              outfit,
              expr,
              pos,
              anim: inst.anim,
              animKey,
              fx,
              scale,
              visible: true,
              hideAnim: 'fade_out',
            },
          };
          pc++;
          break;
        }

        case 'char_hide': {
          const updated = { ...nextStage.characters };
          if (inst.id === 'all') {
            for (const key of Object.keys(updated)) {
              if (updated[key].visible) {
                updated[key] = {
                  ...updated[key],
                  visible: false,
                  hideAnim: inst.anim,
                };
              }
            }
          } else if (updated[inst.id]) {
            updated[inst.id] = {
              ...updated[inst.id],
              visible: false,
              hideAnim: inst.anim,
            };
          }
          nextStage.characters = updated;
          pc++;
          break;
        }

        case 'char_anim': {
          const existing = nextStage.characters[inst.id];
          if (existing) {
            nextStage.characters = {
              ...nextStage.characters,
              [inst.id]: {
                ...existing,
                anim: inst.anim,
                animKey: existing.animKey + 1,
                fx:
                  inst.fx && inst.fx !== 'keep' ? inst.fx : existing.fx,
              },
            };
          }
          pc++;
          break;
        }

        case 'char_fx': {
          const existing = nextStage.characters[inst.id];
          if (existing) {
            nextStage.characters = {
              ...nextStage.characters,
              [inst.id]: {
                ...existing,
                fx: inst.fx,
              },
            };
          }
          pc++;
          break;
        }

        case 'comms_open': {
          const outfit = inst.outfit ?? getDefaultOutfit(inst.id);
          const info = getCharacterDisplayInfo(inst.id);
          const label = inst.label || info.codename || info.name;
          const comms = { ...nextStage.comms };
          // Avoid duplicate window if same character is already in the other slot
          if (comms.left?.id === inst.id && inst.slot !== 'left') {
            comms.left = null;
          }
          if (comms.right?.id === inst.id && inst.slot !== 'right') {
            comms.right = null;
          }
          const prev = comms[inst.slot];
          comms[inst.slot] = {
            id: inst.id,
            outfit,
            expr: inst.expr,
            label,
            anim: 'none',
            animKey: (prev?.animKey ?? 0) + 1,
            slot: inst.slot,
          };
          nextStage.comms = comms;
          pc++;
          break;
        }

        case 'comms_expr': {
          const comms = { ...nextStage.comms };
          if (comms.left?.id === inst.id) {
            comms.left = {
              ...comms.left,
              expr: inst.expr,
              anim: inst.anim,
              animKey: comms.left.animKey + 1,
            };
          }
          if (comms.right?.id === inst.id) {
            comms.right = {
              ...comms.right,
              expr: inst.expr,
              anim: inst.anim,
              animKey: comms.right.animKey + 1,
            };
          }
          nextStage.comms = comms;
          pc++;
          break;
        }

        case 'comms_close': {
          if (inst.id === 'all') {
            nextStage.comms = { left: null, right: null };
          } else {
            const comms = { ...nextStage.comms };
            if (comms.left?.id === inst.id) comms.left = null;
            if (comms.right?.id === inst.id) comms.right = null;
            nextStage.comms = comms;
          }
          pc++;
          break;
        }

        case 'hud_msg': {
          this.pushHudMessage({
            from: inst.from,
            code: inst.code,
            accent: inst.accent,
            message: inst.message,
          });
          pc++;
          break;
        }

        case 'hud_mode': {
          nextStage.hudMode = inst.mode;
          pc++;
          break;
        }

        case 'bgm': {
          nextStage.bgm = { id: inst.id, volume: inst.volume };
          if (inst.id) {
            audioManager.playBgm(inst.id, inst.fade, inst.volume);
          } else {
            audioManager.stopBgm(inst.fade);
          }
          pc++;
          break;
        }

        case 'se': {
          if (inst.action === 'stop_all') {
            nextStage.loopingSe = [];
            audioManager.stopAllSe();
          } else if (inst.action === 'stop' && inst.id) {
            nextStage.loopingSe = nextStage.loopingSe.filter((s) => s !== inst.id);
            audioManager.stopSe(inst.id);
          } else if (inst.action === 'play' && inst.id) {
            if (inst.loop) {
              if (!nextStage.loopingSe.includes(inst.id)) {
                nextStage.loopingSe = [...nextStage.loopingSe, inst.id];
              }
              audioManager.playSe(inst.id, { loop: true, volume: inst.volume });
            } else if (!skippingNow) {
              audioManager.playSe(inst.id, { loop: false, volume: inst.volume });
            }
          }
          pc++;
          break;
        }

        case 'voice': {
          nextStage.pendingVoice = inst.path;
          pc++;
          break;
        }

        case 'effect': {
          const effect: ActiveEffect = {
            type: inst.effectType,
            duration: inst.duration,
            key: ++this.effectSeq,
          };
          this.activeEffect = effect;
          if (this.effectTimer !== null) window.clearTimeout(this.effectTimer);
          this.effectTimer = window.setTimeout(() => {
            if (this.activeEffect?.key === effect.key) {
              this.activeEffect = null;
              this.emit();
            }
          }, Math.max(inst.duration + 80, 200));
          pc++;
          break;
        }

        case 'set': {
          this.stage = nextStage;
          this.applyMutation(inst.mutation, !skippingNow);
          nextStage = { ...this.stage };
          pc++;
          break;
        }

        case 'toast': {
          this.pushToast({ text: inst.text, type: inst.toastType });
          pc++;
          break;
        }

        case 'goto': {
          const targetScene = this.script.scenes[inst.target];
          if (targetScene) {
            pc = targetScene.index;
          } else {
            console.warn(
              `[MIRAGE☆CODE] Missing @goto target "${inst.target}" at ${inst.sourceFile}:${inst.lineNumber}`,
            );
            pc++;
          }
          break;
        }

        case 'wait': {
          nextStage.pc = pc + 1;
          this.stage = nextStage;
          this.isWaiting = true;
          if (this.canSkipCurrent()) {
            this.scheduleSkip();
          } else {
            this.waitTimer = window.setTimeout(() => {
              this.waitTimer = null;
              this.isWaiting = false;
              this.stepFrom(this.stage.pc);
            }, inst.ms);
          }
          this.emit();
          return;
        }

        case 'choice': {
          nextStage.pc = pc;
          nextStage.choices = inst.options;
          this.stage = nextStage;
          this.autoMode = false;
          this.skipMode = false;
          this.isWaiting = false;
          this.emit();
          return;
        }

        case 'ending': {
          nextStage.pc = pc;
          nextStage.choices = null;
          nextStage.loopingSe = [];
          nextStage.ending = { title: inst.title, subtitle: inst.subtitle };
          this.stage = nextStage;
          this.screen = 'ending';
          this.autoMode = false;
          this.skipMode = false;
          this.uiHidden = false;
          this.isWaiting = false;
          audioManager.stopAllSe();
          audioManager.stopVoice();
          this.emit();
          return;
        }

        case 'dialogue': {
          const wasRead = this.readNodeSet.has(inst.nodeId);
          const voice = nextStage.pendingVoice;
          nextStage.pendingVoice = null;
          nextStage.pc = pc;
          nextStage.choices = null;

          const entry: DialogueEntry = {
            nodeId: inst.nodeId,
            speaker: inst.speaker,
            speakerId: inst.speakerId,
            tag: inst.tag,
            isComms: inst.isComms,
            isOS: inst.isOS,
            isWhisper: inst.isWhisper,
            accent: inst.accent,
            text: inst.text,
            voice,
            isRead: wasRead,
          };
          nextStage.currentDialogue = entry;

          const lastBacklog = nextStage.backlog[nextStage.backlog.length - 1];
          if (
            !lastBacklog ||
            lastBacklog.nodeId !== inst.nodeId ||
            lastBacklog.text !== inst.text
          ) {
            const logItem: BacklogEntry = {
              id: this.nextUid('log'),
              kind: inst.speaker ? 'dialogue' : 'narration',
              nodeId: inst.nodeId,
              sceneId: nextStage.sceneId,
              speaker: inst.speaker,
              speakerId: inst.speakerId,
              tag: inst.tag,
              isComms: inst.isComms,
              isOS: inst.isOS,
              accent: inst.accent,
              text: inst.text,
              voice,
            };
            const updatedLog = [...nextStage.backlog, logItem];
            if (updatedLog.length > MAX_BACKLOG_ENTRIES) {
              updatedLog.splice(0, updatedLog.length - MAX_BACKLOG_ENTRIES);
            }
            nextStage.backlog = updatedLog;
          }

          if (!wasRead) {
            this.readNodeSet.add(inst.nodeId);
            this.schedulePersistGlobal(false);
          }

          this.stage = nextStage;
          this.isWaiting = false;

          if (voice && !this.canSkipCurrent()) {
            audioManager.playVoice(voice, inst.speakerId);
          } else {
            audioManager.stopVoice();
          }

          this.startTypewriter(inst.text);
          this.emit();
          return;
        }
      }
    }

    console.error(
      `[MIRAGE☆CODE] Aborted batch after ${MAX_STEPS_PER_BATCH} steps (possible @goto loop near pc=${pc})`,
    );
    this.stage = nextStage;
    this.autoMode = false;
    this.skipMode = false;
    this.emit();
  }

  public unlockAudio = (): void => {
    audioManager.unlock();
  };

  public playTitleBgm = (): void => {
    audioManager.unlock();
    audioManager.playBgm('bgm_title', 900, 0.9);
  };

  public playUiClick = (): void => {
    audioManager.playUiClick();
  };

  public playUiHover = (): void => {
    audioManager.playUiHover();
  };

  public startNewGame = (sceneId?: string): void => {
    audioManager.unlock();
    audioManager.stopAllSe();
    audioManager.stopVoice();
    this.clearPlaybackTimers();
    this.clearTransientOverlays();

    this.stage = createEmptyStage();
    this.screen = 'playing';
    this.autoMode = false;
    this.skipMode = false;
    this.uiHidden = false;
    this.activeModal = null;
    this.isTyping = false;
    this.isWaiting = false;
    this.displayedText = '';

    let startPc = 0;
    if (sceneId && this.script.scenes[sceneId]) {
      startPc = this.script.scenes[sceneId].index;
    }
    this.stepFrom(startPc);
  };

  public jumpToScene = (sceneId: string): void => {
    const target = this.script.scenes[sceneId];
    if (!target) return;
    audioManager.unlock();
    this.clearPlaybackTimers();
    this.isTyping = false;
    this.isWaiting = false;
    this.stage = { ...this.stage, choices: null, ending: null };
    this.screen = 'playing';
    this.activeModal = null;
    this.stepFrom(target.index);
  };

  public advance = (): void => {
    audioManager.unlock();
    if (this.screen !== 'playing' || this.activeModal !== null) return;
    if (this.uiHidden) {
      this.uiHidden = false;
      this.emit();
      return;
    }
    if (this.isWaiting) {
      if (this.waitTimer !== null) {
        window.clearTimeout(this.waitTimer);
        this.waitTimer = null;
      }
      this.isWaiting = false;
      this.stepFrom(this.stage.pc);
      return;
    }
    if (this.isTyping) {
      this.finishTyping();
      return;
    }
    if (this.stage.choices !== null) return;

    if (this.skipMode) {
      this.skipMode = false;
    }
    if (this.autoTimer !== null) {
      window.clearTimeout(this.autoTimer);
      this.autoTimer = null;
    }
    audioManager.stopVoice();
    this.stepFrom(this.stage.pc + 1);
  };

  public selectChoice = (optionIndex: number): void => {
    audioManager.unlock();
    const choices = this.stage.choices;
    if (!choices) return;
    const option = choices[optionIndex];
    if (!option) return;

    audioManager.playUiClick();

    for (const eff of option.effects) {
      this.applyMutation(eff, true);
    }

    const logItem: BacklogEntry = {
      id: this.nextUid('log'),
      kind: 'choice',
      nodeId: this.stage.nodeId,
      sceneId: this.stage.sceneId,
      speaker: '选择',
      speakerId: 'saku',
      tag: option.hint ?? null,
      isComms: false,
      isOS: false,
      accent: option.accent ?? '#4A90D9',
      text: option.label,
      voice: null,
      choiceTag: option.tag,
    };
    const updatedLog = [...this.stage.backlog, logItem];
    if (updatedLog.length > MAX_BACKLOG_ENTRIES) {
      updatedLog.splice(0, updatedLog.length - MAX_BACKLOG_ENTRIES);
    }

    this.stage = {
      ...this.stage,
      choices: null,
      backlog: updatedLog,
    };

    const targetScene = this.script.scenes[option.goto];
    const nextPc = targetScene ? targetScene.index : this.stage.pc + 1;
    if (!targetScene) {
      console.warn(
        `[MIRAGE☆CODE] Missing @choice goto target "${option.goto}"`,
      );
    }
    this.stepFrom(nextPc);
  };

  public toggleAuto = (): void => {
    audioManager.unlock();
    if (this.screen !== 'playing' || this.stage.choices !== null) return;
    this.autoMode = !this.autoMode;
    if (this.autoMode) {
      this.skipMode = false;
      if (this.skipTimer !== null) {
        window.clearTimeout(this.skipTimer);
        this.skipTimer = null;
      }
      if (!this.isTyping && !this.isWaiting && this.activeModal === null && !this.uiHidden) {
        this.scheduleAuto();
      }
    } else if (this.autoTimer !== null) {
      window.clearTimeout(this.autoTimer);
      this.autoTimer = null;
    }
    this.emit();
  };

  public toggleSkip = (): void => {
    audioManager.unlock();
    if (this.screen !== 'playing' || this.stage.choices !== null) return;
    this.skipMode = !this.skipMode;
    if (this.skipMode) {
      this.autoMode = false;
      if (this.autoTimer !== null) {
        window.clearTimeout(this.autoTimer);
        this.autoTimer = null;
      }
      if (this.canSkipCurrent()) {
        if (this.isTyping) {
          this.finishTyping();
        } else {
          this.scheduleSkip();
        }
      } else {
        this.skipMode = false;
        this.pushToast({ text: '当前为未读剧情，已在设置中关闭跳过未读', type: 'info' });
      }
    } else if (this.skipTimer !== null) {
      window.clearTimeout(this.skipTimer);
      this.skipTimer = null;
    }
    this.emit();
  };

  public setUiHidden = (hidden: boolean): void => {
    if (this.screen !== 'playing' && hidden) return;
    if (this.uiHidden === hidden) return;
    this.uiHidden = hidden;
    if (hidden) {
      this.autoMode = false;
      this.skipMode = false;
      if (this.autoTimer !== null) {
        window.clearTimeout(this.autoTimer);
        this.autoTimer = null;
      }
      if (this.skipTimer !== null) {
        window.clearTimeout(this.skipTimer);
        this.skipTimer = null;
      }
    }
    this.emit();
  };

  public toggleUiHidden = (): void => {
    this.setUiHidden(!this.uiHidden);
  };

  public openModal = (modal: Exclude<ModalType, null>): void => {
    audioManager.unlock();
    this.activeModal = modal;
    this.autoMode = false;
    this.skipMode = false;
    if (this.autoTimer !== null) {
      window.clearTimeout(this.autoTimer);
      this.autoTimer = null;
    }
    if (this.skipTimer !== null) {
      window.clearTimeout(this.skipTimer);
      this.skipTimer = null;
    }
    this.emit();
  };

  public closeModal = (): void => {
    if (this.activeModal === null) return;
    this.activeModal = null;
    this.emit();
  };

  public returnToTitle = (): void => {
    audioManager.unlock();
    audioManager.stopVoice();
    audioManager.stopAllSe();
    this.clearPlaybackTimers();
    this.clearTransientOverlays();
    this.autoMode = false;
    this.skipMode = false;
    this.uiHidden = false;
    this.activeModal = null;
    this.isTyping = false;
    this.isWaiting = false;
    this.screen = 'title';
    audioManager.playBgm('bgm_title', 900, 0.9);
    this.emit();
  };

  public updateConfig = (partial: Partial<GameConfig>): void => {
    const merged = normalizeConfig({
      ...this.config,
      ...partial,
      charVoiceVolumes: {
        ...this.config.charVoiceVolumes,
        ...(partial.charVoiceVolumes ?? {}),
      },
    });
    this.config = merged;
    audioManager.applyConfig(merged);
    this.schedulePersistGlobal(false);
    this.emit();
  };

  public setCharVoiceVolume = (charId: CharacterId, volume: number): void => {
    this.updateConfig({
      charVoiceVolumes: {
        ...this.config.charVoiceVolumes,
        [charId]: volume,
      },
    });
  };

  public resetConfig = (): void => {
    this.config = cloneData(DEFAULT_CONFIG);
    audioManager.applyConfig(this.config);
    this.schedulePersistGlobal(true);
    this.emit();
  };

  public saveToSlot = (index: number): boolean => {
    if (this.screen === 'title') return false;
    const saved = saveManualSlot(index, this.stage);
    if (!saved) return false;
    const next = [...this.saveSlots];
    next[index] = saved;
    this.saveSlots = next;
    this.pushToast({ text: `已保存至存档 ${index + 1}`, type: 'info' });
    this.emit();
    return true;
  };

  public deleteSlot = (index: number): boolean => {
    if (!deleteManualSlot(index)) return false;
    const next = [...this.saveSlots];
    next[index] = null;
    this.saveSlots = next;
    this.emit();
    return true;
  };

  public loadFromSlot = (index: number): boolean => {
    const slot = loadManualSlot(index);
    if (!slot) return false;
    this.restoreSlot(slot, `已读取存档 ${index + 1}`);
    return true;
  };

  public quickSave = (): boolean => {
    if (this.screen === 'title') return false;
    const saved = saveQuickSave(this.stage);
    if (!saved) return false;
    this.quickSaveSlot = saved;
    this.pushToast({ text: '已快速存档 (Q.SAVE)', type: 'info' });
    this.emit();
    return true;
  };

  public quickLoad = (): boolean => {
    const slot = loadQuickSave();
    if (!slot) {
      this.pushToast({ text: '暂无快速存档', type: 'info' });
      this.emit();
      return false;
    }
    this.restoreSlot(slot, '已读取快速存档 (Q.LOAD)');
    return true;
  };

  public continueGame = (): boolean => {
    const latest = getLatestSaveSlot();
    if (!latest) return false;
    this.restoreSlot(latest, '已继续上次进度');
    return true;
  };

  private restoreSlot(slot: SaveSlot, toastText: string): void {
    audioManager.unlock();
    this.clearPlaybackTimers();
    this.clearTransientOverlays();

    const restored = cloneData(slot.snapshot);
    this.stage = restored;
    this.screen = restored.ending ? 'ending' : 'playing';
    this.autoMode = false;
    this.skipMode = false;
    this.uiHidden = false;
    this.activeModal = null;
    this.isWaiting = false;

    const text = restored.currentDialogue?.text ?? '';
    this.typingFullText = text;
    this.typingChars = Array.from(text);
    this.typingShownCount = this.typingChars.length;
    this.displayedText = text;
    this.isTyping = false;

    if (restored.bgm.id) {
      audioManager.playBgm(restored.bgm.id, 600, restored.bgm.volume);
    } else {
      audioManager.stopBgm(400);
    }
    audioManager.syncLoopingSe(restored.loopingSe ?? []);
    audioManager.stopVoice();

    this.pushToast({ text: toastText, type: 'info' });
    this.emit();
  }

  public replayVoice = (entry: Pick<DialogueEntry | BacklogEntry, 'voice' | 'speakerId'>): void => {
    audioManager.unlock();
    if (!entry.voice) return;
    audioManager.playVoice(entry.voice, entry.speakerId);
  };

  public isNodeRead = (nodeId: string): boolean => this.readNodeSet.has(nodeId);

  public isCgUnlocked = (cgId: string): boolean =>
    this.unlockedCgs.includes(cgId);

  // Global keyboard / wheel / right-click bindings (ref-counted across hooks)
  public attachInputListeners(): () => void {
    this.inputRefCount++;
    if (!this.inputAttached && typeof window !== 'undefined') {
      this.inputAttached = true;
      window.addEventListener('keydown', this.handleKeyDown);
      window.addEventListener('keyup', this.handleKeyUp);
      window.addEventListener('blur', this.handleWindowBlur);
      window.addEventListener('wheel', this.handleWheel, { passive: true });
      window.addEventListener('contextmenu', this.handleContextMenu);
      window.addEventListener('pointerdown', this.handleFirstGesture, {
        passive: true,
      });
    }
    return () => {
      this.inputRefCount = Math.max(0, this.inputRefCount - 1);
      if (this.inputRefCount === 0 && this.inputAttached && typeof window !== 'undefined') {
        this.inputAttached = false;
        window.removeEventListener('keydown', this.handleKeyDown);
        window.removeEventListener('keyup', this.handleKeyUp);
        window.removeEventListener('blur', this.handleWindowBlur);
        window.removeEventListener('wheel', this.handleWheel);
        window.removeEventListener('contextmenu', this.handleContextMenu);
        window.removeEventListener('pointerdown', this.handleFirstGesture);
      }
    };
  }

  private handleFirstGesture = (): void => {
    audioManager.unlock();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      if (this.activeModal !== null) {
        e.preventDefault();
        this.closeModal();
      } else if (this.screen === 'playing') {
        e.preventDefault();
        if (this.uiHidden) {
          this.setUiHidden(false);
        } else {
          this.openModal('config');
        }
      }
      return;
    }

    if (isEditableElement(e.target)) return;
    if (this.screen !== 'playing' || this.activeModal !== null) return;

    if (e.key === 'Control') {
      if (!this.ctrlSkipping) {
        this.ctrlSkipping = true;
        if (this.canSkipCurrent()) {
          if (this.isTyping) {
            this.finishTyping();
          } else {
            this.scheduleSkip();
          }
        }
        this.emit();
      }
      return;
    }

    if (
      (e.key === 'h' || e.key === 'H') &&
      !e.repeat &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      e.preventDefault();
      this.toggleUiHidden();
      return;
    }

    if (e.key === ' ' || e.code === 'Space' || e.key === 'Enter') {
      if (isInteractiveButton(e.target)) return;
      e.preventDefault();
      if (!e.repeat) {
        this.advance();
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (e.key === 'Control' && this.ctrlSkipping) {
      this.ctrlSkipping = false;
      if (!this.skipMode && this.skipTimer !== null) {
        window.clearTimeout(this.skipTimer);
        this.skipTimer = null;
      }
      this.emit();
    }
  };

  private handleWindowBlur = (): void => {
    if (this.ctrlSkipping) {
      this.ctrlSkipping = false;
      if (!this.skipMode && this.skipTimer !== null) {
        window.clearTimeout(this.skipTimer);
        this.skipTimer = null;
      }
      this.emit();
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.screen !== 'playing' || this.activeModal !== null || this.uiHidden) {
      return;
    }
    if (e.deltaY < -20) {
      this.openModal('backlog');
    }
  };

  public handleContextMenu = (e: MouseEvent): void => {
    if (e.shiftKey) return; // Keep Shift+RightClick available for DevTools
    if (this.screen !== 'playing' || this.activeModal !== null) return;
    e.preventDefault();
    this.toggleUiHidden();
  };
}

export const gameEngine = new GameEngine();

const boundActions = {
  startNewGame: gameEngine.startNewGame,
  continueGame: gameEngine.continueGame,
  jumpToScene: gameEngine.jumpToScene,
  advance: gameEngine.advance,
  finishTyping: gameEngine.finishTyping,
  selectChoice: gameEngine.selectChoice,
  toggleAuto: gameEngine.toggleAuto,
  toggleSkip: gameEngine.toggleSkip,
  setUiHidden: gameEngine.setUiHidden,
  toggleUiHidden: gameEngine.toggleUiHidden,
  openModal: gameEngine.openModal,
  closeModal: gameEngine.closeModal,
  returnToTitle: gameEngine.returnToTitle,
  updateConfig: gameEngine.updateConfig,
  setCharVoiceVolume: gameEngine.setCharVoiceVolume,
  resetConfig: gameEngine.resetConfig,
  saveToSlot: gameEngine.saveToSlot,
  loadFromSlot: gameEngine.loadFromSlot,
  deleteSlot: gameEngine.deleteSlot,
  quickSave: gameEngine.quickSave,
  quickLoad: gameEngine.quickLoad,
  dismissHudMessage: gameEngine.dismissHudMessage,
  dismissToast: gameEngine.dismissToast,
  replayVoice: gameEngine.replayVoice,
  unlockAudio: gameEngine.unlockAudio,
  playTitleBgm: gameEngine.playTitleBgm,
  playUiClick: gameEngine.playUiClick,
  playUiHover: gameEngine.playUiHover,
  isNodeRead: gameEngine.isNodeRead,
  isCgUnlocked: gameEngine.isCgUnlocked,
};

export type GameEngineActions = typeof boundActions;
export type UseGameEngineResult = GameEngineState & GameEngineActions;

export function useGameEngine(
  options?: { bindInput?: boolean },
): UseGameEngineResult {
  const state = useSyncExternalStore(
    gameEngine.subscribe,
    gameEngine.getSnapshot,
    gameEngine.getSnapshot,
  );

  const shouldBind = options?.bindInput ?? true;
  useEffect(() => {
    if (!shouldBind) return;
    return gameEngine.attachInputListeners();
  }, [shouldBind]);

  return { ...state, ...boundActions };
}
