import type {
  CharacterId,
  GameConfig,
  GlobalProgress,
  SaveSlot,
  StageSnapshot,
} from './types';

export const SAVE_SLOT_COUNT = 6;

const STORAGE_PREFIX = 'mirage_code_v1:';
const GLOBAL_KEY = `${STORAGE_PREFIX}global`;
const QUICK_KEY = `${STORAGE_PREFIX}quick`;
const slotKey = (index: number) => `${STORAGE_PREFIX}slot_${index}`;

export const DEFAULT_CONFIG: GameConfig = {
  textSpeedCps: 42,
  autoDelayMs: 1600,
  skipUnread: true,
  masterVolume: 0.85,
  bgmVolume: 0.55,
  seVolume: 0.75,
  voiceVolume: 0.9,
  charVoiceVolumes: {
    shio: 1.0,
    rino: 1.0,
    mahiru: 1.0,
    reina: 1.0,
    ren: 1.0,
  },
  muted: false,
};

export function cloneData<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value);
    } catch {
      // Fall back to JSON clone
    }
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

function getStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

function readJson<T>(key: string): T | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function clamp01(n: unknown, fallback: number): number {
  const v = typeof n === 'number' && Number.isFinite(n) ? n : fallback;
  return Math.max(0, Math.min(1, v));
}

export function normalizeConfig(partial?: Partial<GameConfig> | null): GameConfig {
  const src = partial ?? {};
  const srcChar = src.charVoiceVolumes ?? ({} as Partial<Record<CharacterId, number>>);
  return {
    textSpeedCps:
      typeof src.textSpeedCps === 'number' && Number.isFinite(src.textSpeedCps)
        ? Math.max(0, Math.min(300, src.textSpeedCps))
        : DEFAULT_CONFIG.textSpeedCps,
    autoDelayMs:
      typeof src.autoDelayMs === 'number' && Number.isFinite(src.autoDelayMs)
        ? Math.max(400, Math.min(8000, src.autoDelayMs))
        : DEFAULT_CONFIG.autoDelayMs,
    skipUnread:
      typeof src.skipUnread === 'boolean'
        ? src.skipUnread
        : DEFAULT_CONFIG.skipUnread,
    masterVolume: clamp01(src.masterVolume, DEFAULT_CONFIG.masterVolume),
    bgmVolume: clamp01(src.bgmVolume, DEFAULT_CONFIG.bgmVolume),
    seVolume: clamp01(src.seVolume, DEFAULT_CONFIG.seVolume),
    voiceVolume: clamp01(src.voiceVolume, DEFAULT_CONFIG.voiceVolume),
    charVoiceVolumes: {
      shio: clamp01(srcChar.shio, 1),
      rino: clamp01(srcChar.rino, 1),
      mahiru: clamp01(srcChar.mahiru, 1),
      reina: clamp01(srcChar.reina, 1),
      ren: clamp01(srcChar.ren, 1),
    },
    muted: typeof src.muted === 'boolean' ? src.muted : DEFAULT_CONFIG.muted,
  };
}

export function loadGlobalProgress(): GlobalProgress {
  const saved = readJson<Partial<GlobalProgress>>(GLOBAL_KEY);
  return {
    unlockedCgs: Array.isArray(saved?.unlockedCgs)
      ? Array.from(new Set(saved.unlockedCgs.filter((x): x is string => typeof x === 'string')))
      : [],
    readNodeIds: Array.isArray(saved?.readNodeIds)
      ? Array.from(new Set(saved.readNodeIds.filter((x): x is string => typeof x === 'string')))
      : [],
    config: normalizeConfig(saved?.config),
  };
}

export function saveGlobalProgress(progress: GlobalProgress): boolean {
  return writeJson(GLOBAL_KEY, progress);
}

function buildSaveSlot(
  slotId: string,
  slotIndex: number | null,
  snapshot: StageSnapshot,
): SaveSlot {
  const rawText = snapshot.currentDialogue?.text ?? snapshot.sceneTitle ?? '';
  const excerpt = rawText.length > 64 ? `${rawText.slice(0, 64)}…` : rawText;
  return {
    slotId,
    slotIndex,
    savedAt: Date.now(),
    sceneId: snapshot.sceneId,
    sceneTitle: snapshot.sceneTitle,
    chapter: snapshot.chapter,
    speaker: snapshot.currentDialogue?.speaker ?? null,
    excerpt,
    bgId: snapshot.bg.id,
    cgId: snapshot.cg.id,
    snapshot: cloneData(snapshot),
  };
}

export function loadManualSlot(index: number): SaveSlot | null {
  if (index < 0 || index >= SAVE_SLOT_COUNT) return null;
  const slot = readJson<SaveSlot>(slotKey(index));
  if (!slot || !slot.snapshot) return null;
  return slot;
}

export function loadAllManualSlots(): (SaveSlot | null)[] {
  const slots: (SaveSlot | null)[] = [];
  for (let i = 0; i < SAVE_SLOT_COUNT; i++) {
    slots.push(loadManualSlot(i));
  }
  return slots;
}

export function saveManualSlot(
  index: number,
  snapshot: StageSnapshot,
): SaveSlot | null {
  if (index < 0 || index >= SAVE_SLOT_COUNT) return null;
  const slot = buildSaveSlot(`slot_${index}`, index, snapshot);
  return writeJson(slotKey(index), slot) ? slot : null;
}

export function deleteManualSlot(index: number): boolean {
  if (index < 0 || index >= SAVE_SLOT_COUNT) return false;
  const storage = getStorage();
  if (!storage) return false;
  try {
    storage.removeItem(slotKey(index));
    return true;
  } catch {
    return false;
  }
}

export function loadQuickSave(): SaveSlot | null {
  const slot = readJson<SaveSlot>(QUICK_KEY);
  if (!slot || !slot.snapshot) return null;
  return slot;
}

export function saveQuickSave(snapshot: StageSnapshot): SaveSlot | null {
  const slot = buildSaveSlot('quick', null, snapshot);
  return writeJson(QUICK_KEY, slot) ? slot : null;
}

export function getLatestSaveSlot(): SaveSlot | null {
  const candidates: SaveSlot[] = [];
  const quick = loadQuickSave();
  if (quick) candidates.push(quick);
  for (const slot of loadAllManualSlots()) {
    if (slot) candidates.push(slot);
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.savedAt - a.savedAt);
  return candidates[0];
}
