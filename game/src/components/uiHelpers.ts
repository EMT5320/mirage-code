import type { CharacterId, ChoiceOption, HudMode, SpeakerId } from '../engine/types';

export const STAGE_WIDTH = 1280;
export const STAGE_HEIGHT = 720;

export const HEROINE_IDS: readonly CharacterId[] = ['shio', 'rino', 'mahiru', 'reina'] as const;

export const CHAR_FX_OFFSET_Y: Record<string, number> = {
  ren: -14,
  reina: -6,
  shio: 0,
  mahiru: 14,
  rino: 26,
};

export const CHAR_COMMS_OBJECT_POS: Record<string, string> = {
  ren: '50% 9%',
  reina: '50% 10%',
  shio: '50% 12%',
  mahiru: '50% 15.5%',
  rino: '50% 18%',
};

export interface BgFallbackStyle {
  background: string;
  isNight: boolean;
}

export function getBgFallback(id: string | null, hudMode: HudMode): BgFallbackStyle {
  switch (id) {
    case 'bg_title_island':
      return {
        isNight: false,
        background:
          'linear-gradient(180deg, #2194df 0%, #58c8f2 34%, #b5ebff 60%, #5cb9e8 74%, #2c78c5 100%)',
      };
    case 'bg_safehouse_morning':
      return {
        isNight: false,
        background:
          'radial-gradient(circle at 76% 24%, rgba(255, 244, 206, 0.92), transparent 46%), linear-gradient(160deg, #bce7fb 0%, #f4f7f2 46%, #fde7cc 100%)',
      };
    case 'bg_classroom_day':
      return {
        isNight: false,
        background:
          'linear-gradient(118deg, rgba(255, 252, 232, 0.72) 0%, transparent 45%), linear-gradient(180deg, #74cdf6 0%, #cbeeff 48%, #f2ebe0 82%, #e0ceb4 100%)',
      };
    case 'bg_infirmary_secret':
      return {
        isNight: false,
        background:
          'radial-gradient(circle at 64% 38%, rgba(72, 224, 228, 0.44), transparent 52%), linear-gradient(155deg, #e7f8ff 0%, #c6ecf5 48%, #98c7dc 100%)',
      };
    case 'bg_server_night':
      return {
        isNight: true,
        background:
          'radial-gradient(circle at 50% 34%, rgba(56, 132, 224, 0.34), transparent 54%), linear-gradient(180deg, #070e22 0%, #0f1d40 55%, #091229 100%)',
      };
    default:
      if (hudMode === 'stealth' || hudMode === 'alert') {
        return {
          isNight: true,
          background: 'linear-gradient(180deg, #091128 0%, #162854 100%)',
        };
      }
      return {
        isNight: false,
        background: 'linear-gradient(180deg, #7cd2f7 0%, #daf3ff 56%, #fff8ec 100%)',
      };
  }
}

export function getCgFallbackBg(id: string | null): string {
  if (id === 'cg_locker_blush') {
    return 'radial-gradient(circle at 50% 44%, rgba(255, 134, 174, 0.52), rgba(44, 28, 66, 0.92) 66%, #140e24 100%)';
  }
  return 'radial-gradient(circle at 50% 42%, rgba(92, 168, 240, 0.36), rgba(16, 28, 62, 0.94) 64%, #080f24 100%)';
}

const KNOWN_SPEAKERS = new Set<string>(['shio', 'rino', 'mahiru', 'reina', 'ren', 'saku', 'npc']);

const ACCENT_TO_SPEAKER: Record<string, SpeakerId> = {
  '#7fb8e8': 'shio',
  '#8a7cf6': 'rino',
  '#f5a623': 'mahiru',
  '#d94b6e': 'reina',
  '#5cc27e': 'ren',
  '#4a90d9': 'saku',
};

export function inferChoiceSpeaker(opt: ChoiceOption): SpeakerId | undefined {
  for (const eff of opt.effects) {
    if (eff.key.startsWith('affection.')) {
      const id = eff.key.slice('affection.'.length);
      if (KNOWN_SPEAKERS.has(id)) return id as SpeakerId;
    }
  }
  if (opt.accent) {
    const mapped = ACCENT_TO_SPEAKER[opt.accent.toLowerCase()];
    if (mapped) return mapped;
  }
  const tag = opt.tag ?? '';
  if (tag.includes('汐') || tag.toLowerCase().includes('silver')) return 'shio';
  if (tag.includes('璃乃') || tag.toLowerCase().includes('cipher')) return 'rino';
  if (tag.includes('真昼') || tag.toLowerCase().includes('flash')) return 'mahiru';
  if (tag.includes('玲奈') || tag.toLowerCase().includes('queen')) return 'reina';
  if (tag.includes('莲')) return 'ren';
  return undefined;
}

export function formatTimestamp(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function toPercent(v: number): string {
  return `${Math.round(v * 100)}%`;
}
