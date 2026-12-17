import rawManifest from '../../../assets/manifests/asset_manifest.json';
import { compileScriptFiles } from '../engine/scriptParser';
import type {
  AssetManifest,
  BackgroundAsset,
  BgmAsset,
  CgAsset,
  CharacterAsset,
  CompiledScript,
  ResolvedSprite,
  ScriptFileInput,
  SeAsset,
} from '../engine/types';

const manifest = rawManifest as unknown as AssetManifest;

const bgById = new Map<string, BackgroundAsset>(
  manifest.backgrounds.map((item) => [item.id, item]),
);
const cgById = new Map<string, CgAsset>(
  manifest.cg.map((item) => [item.id, item]),
);
const charById = new Map<string, CharacterAsset>(
  manifest.characters.map((item) => [item.id, item]),
);
const bgmById = new Map<string, BgmAsset>(
  manifest.audio.bgm.map((item) => [item.id, item]),
);
const seById = new Map<string, SeAsset>(
  manifest.audio.se.map((item) => [item.id, item]),
);

const FALLBACK_CHAR_META: Record<
  string,
  { name: string; codename: string | null; color: string }
> = {
  shio: { name: '雾岛 汐', codename: 'Silver', color: '#7FB8E8' },
  rino: { name: '浅仓 璃乃', codename: 'Cipher', color: '#8A7CF6' },
  mahiru: { name: '橘 真昼', codename: 'Flash', color: '#F5A623' },
  reina: { name: '绯宫 玲奈', codename: 'Queen', color: '#D94B6E' },
  ren: { name: '佐伯 莲', codename: null, color: '#5CC27E' },
  saku: { name: '神代 朔', codename: 'Rook', color: '#4A90D9' },
};

const USE_WEBP_IMAGES = import.meta.env.VITE_IMG_EXT === 'webp';

export function assetUrl(relPath: string): string {
  if (!relPath) return '';
  if (/^(https?:|data:|blob:)/i.test(relPath)) return relPath;
  const base = (import.meta.env.BASE_URL ?? './').replace(/\/+$/, '');
  const clean = relPath.replace(/^\.?\//, '');
  return `${base}/${clean}`;
}

function imageAssetUrl(relPath: string): string {
  const mapped =
    USE_WEBP_IMAGES && /\.png$/i.test(relPath)
      ? relPath.replace(/\.png$/i, '.webp')
      : relPath;
  return assetUrl(mapped);
}

export function getManifest(): AssetManifest {
  return manifest;
}

export function getBackgroundMeta(id: string): BackgroundAsset | undefined {
  return bgById.get(id);
}

export function getBackgroundUrl(id: string | null): string | null {
  if (!id) return null;
  const meta = bgById.get(id);
  return imageAssetUrl(meta ? meta.file : `backgrounds/${id}.png`);
}

export function getCgMeta(id: string): CgAsset | undefined {
  return cgById.get(id);
}

export function getCgUrl(id: string | null): string | null {
  if (!id) return null;
  const meta = cgById.get(id);
  return imageAssetUrl(meta ? meta.file : `cg/${id}.png`);
}

export function getAllCgs(): CgAsset[] {
  return manifest.cg;
}

export function getCharacterMeta(id: string): CharacterAsset | undefined {
  return charById.get(id);
}

export function getAllCharacters(): CharacterAsset[] {
  return manifest.characters;
}

export function getCharacterDisplayInfo(id: string): {
  name: string;
  codename: string | null;
  themeColor: string;
} {
  const meta = charById.get(id);
  if (meta) {
    return {
      name: meta.name,
      codename: meta.codename,
      themeColor: meta.themeColor,
    };
  }
  const fb = FALLBACK_CHAR_META[id];
  if (fb) {
    return { name: fb.name, codename: fb.codename, themeColor: fb.color };
  }
  return { name: id, codename: null, themeColor: '#94A3B8' };
}

export function getDefaultOutfit(charId: string): string {
  const meta = charById.get(charId);
  if (meta) {
    const keys = Object.keys(meta.outfits);
    if (keys.length > 0) return keys[0];
  }
  return charId === 'reina' ? 'doctor' : 'uniform';
}

export function getDefaultExpr(charId: string, outfit?: string): string {
  const meta = charById.get(charId);
  const resolvedOutfit = outfit ?? getDefaultOutfit(charId);
  const outfitMeta = meta?.outfits[resolvedOutfit];
  if (outfitMeta && outfitMeta.expressions.length > 0) {
    if (outfitMeta.expressions.includes('normal')) return 'normal';
    return outfitMeta.expressions[0];
  }
  return 'normal';
}

export function getSpriteUrl(
  charId: string,
  outfit?: string,
  expr?: string,
): ResolvedSprite {
  const display = getCharacterDisplayInfo(charId);
  const meta = charById.get(charId);
  const requestedExpr = expr ?? 'normal';

  if (!meta) {
    const resolvedOutfit = outfit ?? 'uniform';
    return {
      url: imageAssetUrl(`characters/${charId}/${resolvedOutfit}/${requestedExpr}.png`),
      charId,
      outfit: resolvedOutfit,
      expr: requestedExpr,
      requestedExpr,
      isFallbackExpr: false,
      displayName: display.name,
      codename: display.codename,
      fallbackColor: display.themeColor,
      existsInManifest: false,
    };
  }

  const outfitKeys = Object.keys(meta.outfits);
  const resolvedOutfit =
    outfit && meta.outfits[outfit]
      ? outfit
      : (outfitKeys[0] ?? 'uniform');
  const outfitMeta = meta.outfits[resolvedOutfit];

  if (!outfitMeta) {
    return {
      url: imageAssetUrl(`characters/${charId}/${resolvedOutfit}/${requestedExpr}.png`),
      charId,
      outfit: resolvedOutfit,
      expr: requestedExpr,
      requestedExpr,
      isFallbackExpr: false,
      displayName: display.name,
      codename: display.codename,
      fallbackColor: display.themeColor,
      existsInManifest: false,
    };
  }

  const exact = outfitMeta.expressions.includes(requestedExpr);
  const resolvedExpr = exact
    ? requestedExpr
    : (outfitMeta.expressions[0] ?? 'normal');

  return {
    url: imageAssetUrl(`${outfitMeta.baseDir}/${resolvedExpr}.png`),
    charId,
    outfit: resolvedOutfit,
    expr: resolvedExpr,
    requestedExpr,
    isFallbackExpr: !exact,
    displayName: display.name,
    codename: display.codename,
    fallbackColor: display.themeColor,
    existsInManifest: true,
  };
}

export function getBgmUrl(id: string): string | null {
  const meta = bgmById.get(id);
  return meta ? assetUrl(meta.file) : null;
}

export function getSeUrl(id: string): string | null {
  const meta = seById.get(id);
  return meta ? assetUrl(meta.file) : null;
}

export function getVoiceUrl(relPath: string): string {
  const clean = relPath.replace(/^\.?\//, '');
  if (clean.startsWith('audio/')) return assetUrl(clean);
  if (clean.startsWith('voice/')) return assetUrl(`audio/${clean}`);
  return assetUrl(`audio/voice/${clean}`);
}

const rawStoryModules = import.meta.glob('../../../story/prologue/*.txt', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

let cachedScript: CompiledScript | null = null;

export function getCompiledScript(): CompiledScript {
  if (cachedScript) return cachedScript;
  const files: ScriptFileInput[] = Object.entries(rawStoryModules)
    .map(([fullPath, content]) => ({
      filename: fullPath.split('/').pop() ?? fullPath,
      content,
    }))
    .sort((a, b) => a.filename.localeCompare(b.filename, 'en'));
  cachedScript = compileScriptFiles(files);
  return cachedScript;
}

export function reloadCompiledScript(): CompiledScript {
  cachedScript = null;
  return getCompiledScript();
}
