export type CharacterId = 'shio' | 'rino' | 'mahiru' | 'reina' | 'ren';

export type SpeakerId = CharacterId | 'saku' | 'npc';

export const VOICE_CHARACTER_IDS: readonly CharacterId[] = [
  'shio',
  'rino',
  'mahiru',
  'reina',
  'ren',
] as const;

export const CANONICAL_SE_IDS = [
  'se_click',
  'se_hover',
  'se_bell',
  'se_comms_on',
  'se_comms_off',
  'se_clash',
  'se_alarm',
  'se_locker_close',
  'se_locker_open',
  'se_heartbeat',
  'se_parfait_alarm',
  'se_phone_vibe',
  'se_land',
  'se_steam',
  'se_footstep_stop',
  'se_curtain',
  'se_affection',
  'se_scan',
] as const;

export type CanonicalSeId = (typeof CANONICAL_SE_IDS)[number];

export const CANONICAL_BGM_IDS = [
  'bgm_title',
  'bgm_daily',
  'bgm_stealth',
  'bgm_comedy',
] as const;

export type CanonicalBgmId = (typeof CANONICAL_BGM_IDS)[number];

export type CharPos = 'far_left' | 'left' | 'center' | 'right' | 'far_right';

export type CharAnim =
  | 'none'
  | 'hop'
  | 'shake'
  | 'nod'
  | 'slide_in'
  | 'fade_in'
  | 'bounce'
  | 'shrink';

export type CharHideAnim = 'fade_out' | 'slide_out';

export type CharFx =
  | 'none'
  | 'blush'
  | 'steam'
  | 'sweat'
  | 'exclaim'
  | 'question'
  | 'sparkle'
  | 'anger';

export type BgFilter = 'none' | 'dim' | 'blur' | 'night_tint' | 'hologram';

export type CgTransition = 'fade' | 'flash' | 'crossfade';

export type CommsSlot = 'left' | 'right';

export type HudMode = 'normal' | 'briefing' | 'stealth' | 'alert';

export type ScreenEffectType =
  | 'flash'
  | 'flash_red'
  | 'shake'
  | 'shake_heavy'
  | 'scan'
  | 'fade_black'
  | 'curtain_close'
  | 'curtain_open'
  | 'spotlight';

export type ToastType = 'info' | 'affection' | 'intel' | 'unlock';

export type ScreenState = 'title' | 'playing' | 'ending';

export type ModalType = null | 'backlog' | 'save' | 'load' | 'config' | 'gallery';

export type VarOp = '=' | '+=' | '-=';

export type VarValue = string | number | boolean;

export interface VarMutation {
  key: string;
  op: VarOp;
  value: VarValue;
}

export interface ChoiceOption {
  index: number;
  label: string;
  goto: string;
  effects: VarMutation[];
  tag?: string;
  accent?: string;
  hint?: string;
}

interface InstructionBase {
  nodeId: string;
  sceneId: string;
  sourceFile: string;
  lineNumber: number;
}

export type Instruction =
  | (InstructionBase & {
      type: 'scene';
      id: string;
      title: string;
      chapter?: string;
    })
  | (InstructionBase & {
      type: 'bg';
      id: string | null;
      fade: number;
      filter: BgFilter;
      keepCg: boolean;
    })
  | (InstructionBase & {
      type: 'cg';
      id: string | null;
      transition: CgTransition;
      duration: number;
      zoom: number;
    })
  | (InstructionBase & {
      type: 'char';
      id: string;
      outfit?: string;
      expr?: string;
      pos?: CharPos;
      anim: CharAnim;
      fx?: CharFx;
      scale?: number;
    })
  | (InstructionBase & {
      type: 'char_hide';
      id: string;
      anim: CharHideAnim;
    })
  | (InstructionBase & {
      type: 'char_anim';
      id: string;
      anim: CharAnim;
      fx?: CharFx | 'keep';
    })
  | (InstructionBase & {
      type: 'char_fx';
      id: string;
      fx: CharFx;
    })
  | (InstructionBase & {
      type: 'comms_open';
      id: string;
      expr: string;
      outfit?: string;
      slot: CommsSlot;
      label?: string;
    })
  | (InstructionBase & {
      type: 'comms_expr';
      id: string;
      expr: string;
      anim: CharAnim;
    })
  | (InstructionBase & {
      type: 'comms_close';
      id: string;
    })
  | (InstructionBase & {
      type: 'hud_msg';
      from: string;
      code?: string;
      accent: string;
      message: string;
    })
  | (InstructionBase & {
      type: 'hud_mode';
      mode: HudMode;
    })
  | (InstructionBase & {
      type: 'bgm';
      id: string | null;
      fade: number;
      volume: number;
    })
  | (InstructionBase & {
      type: 'se';
      action: 'play' | 'stop' | 'stop_all';
      id: string | null;
      loop: boolean;
      volume: number;
    })
  | (InstructionBase & {
      type: 'voice';
      path: string;
    })
  | (InstructionBase & {
      type: 'effect';
      effectType: ScreenEffectType;
      duration: number;
    })
  | (InstructionBase & {
      type: 'wait';
      ms: number;
    })
  | (InstructionBase & {
      type: 'set';
      mutation: VarMutation;
    })
  | (InstructionBase & {
      type: 'toast';
      text: string;
      toastType: ToastType;
    })
  | (InstructionBase & {
      type: 'choice';
      options: ChoiceOption[];
    })
  | (InstructionBase & {
      type: 'goto';
      target: string;
    })
  | (InstructionBase & {
      type: 'ending';
      title: string;
      subtitle: string;
    })
  | (InstructionBase & {
      type: 'dialogue';
      speaker: string | null;
      speakerId: SpeakerId | null;
      tag: string | null;
      isComms: boolean;
      isOS: boolean;
      isWhisper: boolean;
      accent: string;
      text: string;
    });

export interface ParseIssue {
  severity: 'warning' | 'error';
  file: string;
  line: number;
  message: string;
  raw: string;
}

export interface SceneMeta {
  id: string;
  title: string;
  chapter: string;
  index: number;
  sourceFile: string;
  lineNumber: number;
}

export interface CompiledScript {
  instructions: Instruction[];
  scenes: Record<string, SceneMeta>;
  sceneOrder: string[];
  issues: ParseIssue[];
  fileCount: number;
}

export interface BgState {
  id: string | null;
  fade: number;
  filter: BgFilter;
  key: number;
}

export interface CgState {
  id: string | null;
  transition: CgTransition;
  duration: number;
  zoom: number;
  key: number;
}

export interface BgmState {
  id: string | null;
  volume: number;
}

export interface CharacterStageState {
  id: string;
  outfit: string;
  expr: string;
  pos: CharPos;
  anim: CharAnim;
  animKey: number;
  fx: CharFx;
  scale: number;
  visible: boolean;
  hideAnim: CharHideAnim;
}

export interface CommsState {
  id: string;
  outfit: string;
  expr: string;
  label: string;
  anim: CharAnim;
  animKey: number;
  slot: CommsSlot;
}

export interface GameVariables {
  affection: Record<string, number>;
  flags: Record<string, VarValue>;
}

export interface DialogueEntry {
  nodeId: string;
  speaker: string | null;
  speakerId: SpeakerId | null;
  tag: string | null;
  isComms: boolean;
  isOS: boolean;
  isWhisper: boolean;
  accent: string;
  text: string;
  voice: string | null;
  isRead: boolean;
}

export interface BacklogEntry {
  id: string;
  kind: 'dialogue' | 'narration' | 'choice';
  nodeId: string;
  sceneId: string;
  speaker: string | null;
  speakerId: SpeakerId | null;
  tag: string | null;
  isComms: boolean;
  isOS: boolean;
  accent: string;
  text: string;
  voice: string | null;
  choiceTag?: string;
}

export interface EndingState {
  title: string;
  subtitle: string;
}

export interface StageSnapshot {
  sceneId: string;
  sceneTitle: string;
  chapter: string;
  pc: number;
  nodeId: string;
  bg: BgState;
  cg: CgState;
  hudMode: HudMode;
  bgm: BgmState;
  loopingSe: string[];
  characters: Record<string, CharacterStageState>;
  comms: Record<CommsSlot, CommsState | null>;
  variables: GameVariables;
  currentDialogue: DialogueEntry | null;
  choices: ChoiceOption[] | null;
  backlog: BacklogEntry[];
  ending: EndingState | null;
  pendingVoice: string | null;
}

export interface HudMessage {
  id: string;
  from: string;
  code?: string;
  accent: string;
  message: string;
  createdAt: number;
}

export interface ToastItem {
  id: string;
  text: string;
  type: ToastType;
  accent?: string;
  charId?: string;
  delta?: number;
  createdAt: number;
}

export interface ActiveEffect {
  type: ScreenEffectType;
  duration: number;
  key: number;
}

export interface GameConfig {
  textSpeedCps: number;
  autoDelayMs: number;
  skipUnread: boolean;
  masterVolume: number;
  bgmVolume: number;
  seVolume: number;
  voiceVolume: number;
  charVoiceVolumes: Record<CharacterId, number>;
  muted: boolean;
}

export interface SaveSlot {
  slotId: string;
  slotIndex: number | null;
  savedAt: number;
  sceneId: string;
  sceneTitle: string;
  chapter: string;
  speaker: string | null;
  excerpt: string;
  bgId: string | null;
  cgId: string | null;
  snapshot: StageSnapshot;
}

export interface GlobalProgress {
  unlockedCgs: string[];
  readNodeIds: string[];
  config: GameConfig;
}

export interface GameEngineState {
  screen: ScreenState;
  stage: StageSnapshot;
  hudMessages: HudMessage[];
  toasts: ToastItem[];
  activeEffect: ActiveEffect | null;
  isTyping: boolean;
  isWaiting: boolean;
  displayedText: string;
  autoMode: boolean;
  skipMode: boolean;
  ctrlSkipping: boolean;
  uiHidden: boolean;
  activeModal: ModalType;
  config: GameConfig;
  unlockedCgs: string[];
  saveSlots: (SaveSlot | null)[];
  quickSaveSlot: SaveSlot | null;
  hasContinue: boolean;
  scriptReady: boolean;
  scriptIssues: ParseIssue[];
}

export interface BackgroundAsset {
  id: string;
  name: string;
  file: string;
  scene: string;
  priority: string;
  status: string;
}

export interface OutfitAsset {
  expressions: string[];
  baseDir: string;
  priority: string;
  status: string;
}

export interface CharacterAsset {
  id: string;
  name: string;
  codename: string | null;
  themeColor: string;
  outfits: Record<string, OutfitAsset>;
}

export interface CgAsset {
  id: string;
  name: string;
  file: string;
  scene: string;
  priority: string;
  status: string;
}

export interface BgmAsset {
  id: string;
  mood: string;
  file: string;
  status: string;
}

export interface SeAsset {
  id: string;
  desc: string;
  file: string;
  status: string;
}

export interface AssetManifest {
  project: string;
  version: string;
  updatedAt: string;
  resolution: {
    stage: { width: number; height: number };
    sprite: { width: number; height: number };
  };
  backgrounds: BackgroundAsset[];
  characters: CharacterAsset[];
  cg: CgAsset[];
  audio: {
    bgm: BgmAsset[];
    se: SeAsset[];
  };
}

export interface ResolvedSprite {
  url: string;
  charId: string;
  outfit: string;
  expr: string;
  requestedExpr: string;
  isFallbackExpr: boolean;
  displayName: string;
  codename: string | null;
  fallbackColor: string;
  existsInManifest: boolean;
}

export interface ScriptFileInput {
  filename: string;
  content: string;
}
