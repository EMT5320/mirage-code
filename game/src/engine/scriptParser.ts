import type {
  BgFilter,
  CgTransition,
  CharAnim,
  CharFx,
  CharHideAnim,
  CharPos,
  ChoiceOption,
  CommsSlot,
  CompiledScript,
  HudMode,
  Instruction,
  ParseIssue,
  SceneMeta,
  ScreenEffectType,
  ScriptFileInput,
  SpeakerId,
  ToastType,
  VarMutation,
  VarOp,
  VarValue,
} from './types';

export const VALID_BG_FILTERS = new Set<BgFilter>([
  'none',
  'dim',
  'blur',
  'night_tint',
  'hologram',
]);

export const VALID_CG_TRANSITIONS = new Set<CgTransition>([
  'fade',
  'flash',
  'crossfade',
]);

export const VALID_CHAR_POS = new Set<CharPos>([
  'far_left',
  'left',
  'center',
  'right',
  'far_right',
]);

export const VALID_CHAR_ANIMS = new Set<CharAnim>([
  'none',
  'hop',
  'shake',
  'nod',
  'slide_in',
  'fade_in',
  'bounce',
  'shrink',
]);

export const VALID_CHAR_HIDE_ANIMS = new Set<CharHideAnim>([
  'fade_out',
  'slide_out',
]);

export const VALID_CHAR_FX = new Set<CharFx>([
  'none',
  'blush',
  'steam',
  'sweat',
  'exclaim',
  'question',
  'sparkle',
  'anger',
]);

export const VALID_COMMS_SLOTS = new Set<CommsSlot>(['left', 'right']);

export const VALID_HUD_MODES = new Set<HudMode>([
  'normal',
  'briefing',
  'stealth',
  'alert',
]);

export const VALID_EFFECT_TYPES = new Set<ScreenEffectType>([
  'flash',
  'flash_red',
  'shake',
  'shake_heavy',
  'scan',
  'fade_black',
  'curtain_close',
  'curtain_open',
  'spotlight',
]);

export const VALID_TOAST_TYPES = new Set<ToastType>([
  'info',
  'affection',
  'intel',
  'unlock',
]);

interface SpeakerInfo {
  speakerId: SpeakerId;
  accent: string;
}

const SPEAKER_MAP: Record<string, SpeakerInfo> = {
  雾岛汐: { speakerId: 'shio', accent: '#7FB8E8' },
  silver: { speakerId: 'shio', accent: '#7FB8E8' },
  雾岛会长: { speakerId: 'shio', accent: '#7FB8E8' },
  浅仓璃乃: { speakerId: 'rino', accent: '#8A7CF6' },
  cipher: { speakerId: 'rino', accent: '#8A7CF6' },
  橘真昼: { speakerId: 'mahiru', accent: '#F5A623' },
  flash: { speakerId: 'mahiru', accent: '#F5A623' },
  绯宫玲奈: { speakerId: 'reina', accent: '#D94B6E' },
  绯宫老师: { speakerId: 'reina', accent: '#D94B6E' },
  queen: { speakerId: 'reina', accent: '#D94B6E' },
  佐伯莲: { speakerId: 'ren', accent: '#5CC27E' },
  神代朔: { speakerId: 'saku', accent: '#4A90D9' },
  rook: { speakerId: 'saku', accent: '#4A90D9' },
};

export const NARRATION_ACCENT = '#CBD5E1';
export const NPC_ACCENT = '#94A3B8';

export function resolveSpeakerInfo(speaker: string): SpeakerInfo {
  const normalized = speaker.replace(/\s+/g, '').toLowerCase();
  const direct = SPEAKER_MAP[normalized];
  if (direct) return direct;
  return { speakerId: 'npc', accent: NPC_ACCENT };
}

interface ParsedArgs {
  positional: string[];
  attrs: Record<string, string>;
}

function unescapeString(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t')
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'")
    .replace(/\\\\/g, '\\');
}

export function tokenizeArgs(input: string): ParsedArgs {
  const positional: string[] = [];
  const attrs: Record<string, string> = {};
  let i = 0;
  const len = input.length;

  const readQuoted = (quote: string): string => {
    i++; // skip opening quote
    let buf = '';
    while (i < len) {
      const ch = input[i];
      if (ch === '\\' && i + 1 < len) {
        buf += ch + input[i + 1];
        i += 2;
        continue;
      }
      if (ch === quote) {
        i++; // skip closing quote
        break;
      }
      buf += ch;
      i++;
    }
    return unescapeString(buf);
  };

  while (i < len) {
    while (i < len && /\s/.test(input[i])) i++;
    if (i >= len) break;

    const ch = input[i];
    if (ch === '"' || ch === "'") {
      positional.push(readQuoted(ch));
      continue;
    }

    // Read bare token up to whitespace or '='
    const start = i;
    while (i < len && !/\s/.test(input[i]) && input[i] !== '=') {
      i++;
    }

    if (i < len && input[i] === '=' && i > start) {
      const key = input.slice(start, i);
      i++; // skip '='
      let value = '';
      if (i < len && (input[i] === '"' || input[i] === "'")) {
        value = readQuoted(input[i]);
      } else {
        const valStart = i;
        while (i < len && !/\s/.test(input[i])) i++;
        value = input.slice(valStart, i);
      }
      attrs[key] = value;
    } else {
      while (i < len && !/\s/.test(input[i])) i++;
      positional.push(input.slice(start, i));
    }
  }

  return { positional, attrs };
}

function parseVarValue(raw: string): VarValue {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return unescapeString(trimmed.slice(1, -1));
  }
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return Number(trimmed);
  }
  return trimmed;
}

export function parseMutation(expr: string): VarMutation | null {
  const match = expr.trim().match(/^([a-zA-Z_][\w.]*)\s*(\+=|-=|=)\s*(.+)$/);
  if (!match) return null;
  const [, key, op, rawVal] = match;
  return {
    key,
    op: op as VarOp,
    value: parseVarValue(rawVal),
  };
}

function parseNumberAttr(
  raw: string | undefined,
  fallback: number,
): number {
  if (raw === undefined) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseBoolAttr(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined) return fallback;
  if (raw === 'true' || raw === '1') return true;
  if (raw === 'false' || raw === '0') return false;
  return fallback;
}

function parseEnumAttr<T extends string>(
  raw: string | undefined,
  valid: Set<T>,
  fallback: T,
  issues: ParseIssue[],
  file: string,
  line: number,
  rawLine: string,
  label: string,
): T {
  if (raw === undefined) return fallback;
  if (valid.has(raw as T)) return raw as T;
  issues.push({
    severity: 'warning',
    file,
    line,
    message: `Unknown ${label} "${raw}", falling back to "${fallback}"`,
    raw: rawLine,
  });
  return fallback;
}

function parseChoiceLine(
  line: string,
  optionIndex: number,
  file: string,
  lineNumber: number,
  issues: ParseIssue[],
): ChoiceOption | null {
  const stripped = line.replace(/^\s*-\s+/, '');
  let rest = stripped;
  let label = '';

  if (rest.startsWith('"') || rest.startsWith("'")) {
    const quote = rest[0];
    let i = 1;
    let buf = '';
    while (i < rest.length) {
      if (rest[i] === '\\' && i + 1 < rest.length) {
        buf += rest[i] + rest[i + 1];
        i += 2;
        continue;
      }
      if (rest[i] === quote) {
        i++;
        break;
      }
      buf += rest[i];
      i++;
    }
    label = unescapeString(buf);
    rest = rest.slice(i).trim();
  } else {
    const arrowIdx = rest.indexOf('->');
    if (arrowIdx === -1) {
      issues.push({
        severity: 'error',
        file,
        line: lineNumber,
        message: 'Invalid @choice option: missing "->" arrow',
        raw: line,
      });
      return null;
    }
    label = rest.slice(0, arrowIdx).trim();
    rest = rest.slice(arrowIdx).trim();
  }

  const gotoMatch = rest.match(/^->\s*goto\s+([^\s[\]]+)([\s\S]*)$/);
  if (!gotoMatch) {
    issues.push({
      severity: 'error',
      file,
      line: lineNumber,
      message: 'Invalid @choice option: expected "-> goto <scene_id>"',
      raw: line,
    });
    return null;
  }

  const target = gotoMatch[1];
  let tail = gotoMatch[2].trim();
  const effects: VarMutation[] = [];

  // Extract optional [...] effects block (supports quoted strings inside)
  const bracketIdx = tail.indexOf('[');
  if (bracketIdx !== -1) {
    let i = bracketIdx + 1;
    let inQuote: string | null = null;
    let closeIdx = -1;
    while (i < tail.length) {
      const ch = tail[i];
      if (inQuote) {
        if (ch === '\\') {
          i += 2;
          continue;
        }
        if (ch === inQuote) inQuote = null;
      } else if (ch === '"' || ch === "'") {
        inQuote = ch;
      } else if (ch === ']') {
        closeIdx = i;
        break;
      }
      i++;
    }

    if (closeIdx === -1) {
      issues.push({
        severity: 'error',
        file,
        line: lineNumber,
        message: 'Unclosed "[" in @choice effects block',
        raw: line,
      });
    } else {
      const block = tail.slice(bracketIdx + 1, closeIdx);
      const parts = splitTopLevel(block, ';');
      for (const part of parts) {
        if (!part.trim()) continue;
        const mut = parseMutation(part);
        if (mut) {
          effects.push(mut);
        } else {
          issues.push({
            severity: 'error',
            file,
            line: lineNumber,
            message: `Invalid @choice effect expression: "${part.trim()}"`,
            raw: line,
          });
        }
      }
      tail = `${tail.slice(0, bracketIdx)} ${tail.slice(closeIdx + 1)}`.trim();
    }
  }

  const { attrs } = tokenizeArgs(tail);

  return {
    index: optionIndex,
    label,
    goto: target,
    effects,
    ...(attrs.tag !== undefined ? { tag: attrs.tag } : {}),
    ...(attrs.accent !== undefined ? { accent: attrs.accent } : {}),
    ...(attrs.hint !== undefined ? { hint: attrs.hint } : {}),
  };
}

function splitTopLevel(input: string, delimiter: string): string[] {
  const result: string[] = [];
  let buf = '';
  let inQuote: string | null = null;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuote) {
      buf += ch;
      if (ch === '\\' && i + 1 < input.length) {
        buf += input[i + 1];
        i++;
      } else if (ch === inQuote) {
        inQuote = null;
      }
    } else if (ch === '"' || ch === "'") {
      inQuote = ch;
      buf += ch;
    } else if (ch === delimiter) {
      result.push(buf);
      buf = '';
    } else {
      buf += ch;
    }
  }
  result.push(buf);
  return result;
}

const INVALID_SPEAKER_PUNCT = /[。，、！？；…「」『』]/;

function findSpeakerColon(line: string): number {
  const asciiColon = line.indexOf(':');
  const fullColon = line.indexOf('：');
  let colonIdx = -1;
  if (asciiColon !== -1 && fullColon !== -1) {
    colonIdx = Math.min(asciiColon, fullColon);
  } else {
    colonIdx = asciiColon !== -1 ? asciiColon : fullColon;
  }
  if (colonIdx <= 0) return -1;

  const quoteIdx = line.indexOf('「');
  if (quoteIdx !== -1 && colonIdx > quoteIdx) return -1;

  const prefix = line.slice(0, colonIdx).trim();
  if (!prefix || prefix.length > 32) return -1;
  if (INVALID_SPEAKER_PUNCT.test(prefix)) return -1;
  return colonIdx;
}

export function compileScriptFiles(files: ScriptFileInput[]): CompiledScript {
  const sorted = [...files].sort((a, b) =>
    a.filename.localeCompare(b.filename, 'en'),
  );

  const instructions: Instruction[] = [];
  const scenes: Record<string, SceneMeta> = {};
  const sceneOrder: string[] = [];
  const issues: ParseIssue[] = [];

  let currentSceneId = 'intro';
  let sceneLocalIndex = 0;

  const nextBase = (sourceFile: string, lineNumber: number) => ({
    nodeId: `${currentSceneId}:${sceneLocalIndex++}`,
    sceneId: currentSceneId,
    sourceFile,
    lineNumber,
  });

  for (const file of sorted) {
    const lines = file.content.replace(/\r\n?/g, '\n').split('\n');
    let i = 0;

    while (i < lines.length) {
      const rawLine = lines[i];
      const lineNumber = i + 1;
      const trimmed = rawLine.trim();

      if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) {
        i++;
        continue;
      }

      if (trimmed.startsWith('@')) {
        const cmdMatch = trimmed.match(/^@([a-zA-Z_][\w]*)(?:\s+([\s\S]*))?$/);
        if (!cmdMatch) {
          issues.push({
            severity: 'error',
            file: file.filename,
            line: lineNumber,
            message: 'Malformed command syntax',
            raw: rawLine,
          });
          i++;
          continue;
        }

        const cmd = cmdMatch[1];
        const argStr = (cmdMatch[2] ?? '').trim();
        const { positional, attrs } = tokenizeArgs(argStr);

        switch (cmd) {
          case 'scene': {
            const id = positional[0];
            if (!id) {
              issues.push({
                severity: 'error',
                file: file.filename,
                line: lineNumber,
                message: '@scene requires an id',
                raw: rawLine,
              });
              break;
            }
            const title = positional[1] ?? attrs.title ?? id;
            const chapter = attrs.chapter;
            currentSceneId = id;
            sceneLocalIndex = 0;
            const index = instructions.length;

            if (scenes[id]) {
              issues.push({
                severity: 'error',
                file: file.filename,
                line: lineNumber,
                message: `Duplicate @scene id "${id}" (first declared in ${scenes[id].sourceFile}:${scenes[id].lineNumber})`,
                raw: rawLine,
              });
            } else {
              scenes[id] = {
                id,
                title,
                chapter: chapter ?? '',
                index,
                sourceFile: file.filename,
                lineNumber,
              };
              sceneOrder.push(id);
            }

            instructions.push({
              ...nextBase(file.filename, lineNumber),
              type: 'scene',
              id,
              title,
              ...(chapter !== undefined ? { chapter } : {}),
            });
            break;
          }

          case 'bg': {
            const rawId = positional[0];
            if (!rawId) {
              issues.push({
                severity: 'error',
                file: file.filename,
                line: lineNumber,
                message: '@bg requires an asset id or "none"',
                raw: rawLine,
              });
              break;
            }
            const id = rawId === 'none' ? null : rawId;
            const fade = parseNumberAttr(attrs.fade, 600);
            const filter = parseEnumAttr(
              attrs.filter,
              VALID_BG_FILTERS,
              'none',
              issues,
              file.filename,
              lineNumber,
              rawLine,
              '@bg filter',
            );
            const keepCg = parseBoolAttr(attrs.keep_cg, false);
            instructions.push({
              ...nextBase(file.filename, lineNumber),
              type: 'bg',
              id,
              fade,
              filter,
              keepCg,
            });
            break;
          }

          case 'cg': {
            const rawId = positional[0];
            if (!rawId) {
              issues.push({
                severity: 'error',
                file: file.filename,
                line: lineNumber,
                message: '@cg requires an asset id or "none"',
                raw: rawLine,
              });
              break;
            }
            const id = rawId === 'none' ? null : rawId;
            const transition = parseEnumAttr(
              attrs.transition,
              VALID_CG_TRANSITIONS,
              'fade',
              issues,
              file.filename,
              lineNumber,
              rawLine,
              '@cg transition',
            );
            const duration = parseNumberAttr(attrs.duration, 600);
            const zoom = parseNumberAttr(attrs.zoom, 1.0);
            instructions.push({
              ...nextBase(file.filename, lineNumber),
              type: 'cg',
              id,
              transition,
              duration,
              zoom,
            });
            break;
          }

          case 'char': {
            const id = positional[0];
            if (!id) {
              issues.push({
                severity: 'error',
                file: file.filename,
                line: lineNumber,
                message: '@char requires a character id',
                raw: rawLine,
              });
              break;
            }
            const pos =
              attrs.pos !== undefined
                ? parseEnumAttr(
                    attrs.pos,
                    VALID_CHAR_POS,
                    'center',
                    issues,
                    file.filename,
                    lineNumber,
                    rawLine,
                    '@char pos',
                  )
                : undefined;
            const anim = parseEnumAttr(
              attrs.anim,
              VALID_CHAR_ANIMS,
              'none',
              issues,
              file.filename,
              lineNumber,
              rawLine,
              '@char anim',
            );
            const fx =
              attrs.fx !== undefined
                ? parseEnumAttr(
                    attrs.fx,
                    VALID_CHAR_FX,
                    'none',
                    issues,
                    file.filename,
                    lineNumber,
                    rawLine,
                    '@char fx',
                  )
                : undefined;
            const scale =
              attrs.scale !== undefined
                ? parseNumberAttr(attrs.scale, 1.0)
                : undefined;
            instructions.push({
              ...nextBase(file.filename, lineNumber),
              type: 'char',
              id,
              ...(attrs.outfit !== undefined ? { outfit: attrs.outfit } : {}),
              ...(attrs.expr !== undefined ? { expr: attrs.expr } : {}),
              ...(pos !== undefined ? { pos } : {}),
              anim,
              ...(fx !== undefined ? { fx } : {}),
              ...(scale !== undefined ? { scale } : {}),
            });
            break;
          }

          case 'char_hide': {
            const id = positional[0];
            if (!id) {
              issues.push({
                severity: 'error',
                file: file.filename,
                line: lineNumber,
                message: '@char_hide requires a character id or "all"',
                raw: rawLine,
              });
              break;
            }
            const anim = parseEnumAttr(
              attrs.anim,
              VALID_CHAR_HIDE_ANIMS,
              'fade_out',
              issues,
              file.filename,
              lineNumber,
              rawLine,
              '@char_hide anim',
            );
            instructions.push({
              ...nextBase(file.filename, lineNumber),
              type: 'char_hide',
              id,
              anim,
            });
            break;
          }

          case 'char_anim': {
            const id = positional[0];
            const rawAnim = positional[1] ?? attrs.anim;
            if (!id || !rawAnim) {
              issues.push({
                severity: 'error',
                file: file.filename,
                line: lineNumber,
                message: '@char_anim requires "<id> <anim>"',
                raw: rawLine,
              });
              break;
            }
            const anim = parseEnumAttr(
              rawAnim,
              VALID_CHAR_ANIMS,
              'none',
              issues,
              file.filename,
              lineNumber,
              rawLine,
              '@char_anim anim',
            );
            let fx: CharFx | 'keep' | undefined = 'keep';
            if (attrs.fx !== undefined && attrs.fx !== 'keep') {
              fx = parseEnumAttr(
                attrs.fx,
                VALID_CHAR_FX,
                'none',
                issues,
                file.filename,
                lineNumber,
                rawLine,
                '@char_anim fx',
              );
            }
            instructions.push({
              ...nextBase(file.filename, lineNumber),
              type: 'char_anim',
              id,
              anim,
              fx,
            });
            break;
          }

          case 'char_fx': {
            const id = positional[0];
            const rawFx = positional[1] ?? attrs.fx;
            if (!id || !rawFx) {
              issues.push({
                severity: 'error',
                file: file.filename,
                line: lineNumber,
                message: '@char_fx requires "<id> <fx|none>"',
                raw: rawLine,
              });
              break;
            }
            const fx = parseEnumAttr(
              rawFx,
              VALID_CHAR_FX,
              'none',
              issues,
              file.filename,
              lineNumber,
              rawLine,
              '@char_fx fx',
            );
            instructions.push({
              ...nextBase(file.filename, lineNumber),
              type: 'char_fx',
              id,
              fx,
            });
            break;
          }

          case 'comms': {
            const sub = positional[0];
            if (sub === 'open') {
              const id = positional[1];
              if (!id) {
                issues.push({
                  severity: 'error',
                  file: file.filename,
                  line: lineNumber,
                  message: '@comms open requires a character id',
                  raw: rawLine,
                });
                break;
              }
              const slot = parseEnumAttr(
                attrs.slot,
                VALID_COMMS_SLOTS,
                'right',
                issues,
                file.filename,
                lineNumber,
                rawLine,
                '@comms slot',
              );
              instructions.push({
                ...nextBase(file.filename, lineNumber),
                type: 'comms_open',
                id,
                expr: attrs.expr ?? 'normal',
                ...(attrs.outfit !== undefined ? { outfit: attrs.outfit } : {}),
                slot,
                ...(attrs.label !== undefined ? { label: attrs.label } : {}),
              });
            } else if (sub === 'expr') {
              const id = positional[1];
              const expr = positional[2] ?? attrs.expr;
              if (!id || !expr) {
                issues.push({
                  severity: 'error',
                  file: file.filename,
                  line: lineNumber,
                  message: '@comms expr requires "<id> <expr>"',
                  raw: rawLine,
                });
                break;
              }
              const anim = parseEnumAttr(
                attrs.anim,
                VALID_CHAR_ANIMS,
                'none',
                issues,
                file.filename,
                lineNumber,
                rawLine,
                '@comms expr anim',
              );
              instructions.push({
                ...nextBase(file.filename, lineNumber),
                type: 'comms_expr',
                id,
                expr,
                anim,
              });
            } else if (sub === 'close') {
              const id = positional[1];
              if (!id) {
                issues.push({
                  severity: 'error',
                  file: file.filename,
                  line: lineNumber,
                  message: '@comms close requires "<id|all>"',
                  raw: rawLine,
                });
                break;
              }
              instructions.push({
                ...nextBase(file.filename, lineNumber),
                type: 'comms_close',
                id,
              });
            } else {
              issues.push({
                severity: 'error',
                file: file.filename,
                line: lineNumber,
                message: `Unknown @comms subcommand "${sub ?? ''}" (expected open|expr|close)`,
                raw: rawLine,
              });
            }
            break;
          }

          case 'hud_msg': {
            const from = attrs.from ?? 'SYSTEM';
            const message = positional[0] ?? attrs.message ?? '';
            const accent = attrs.accent ?? '#7FB8E8';
            if (!message) {
              issues.push({
                severity: 'warning',
                file: file.filename,
                line: lineNumber,
                message: '@hud_msg is missing message text',
                raw: rawLine,
              });
            }
            instructions.push({
              ...nextBase(file.filename, lineNumber),
              type: 'hud_msg',
              from,
              ...(attrs.code !== undefined ? { code: attrs.code } : {}),
              accent,
              message,
            });
            break;
          }

          case 'hud_mode': {
            const mode = parseEnumAttr(
              positional[0] ?? attrs.mode,
              VALID_HUD_MODES,
              'normal',
              issues,
              file.filename,
              lineNumber,
              rawLine,
              '@hud_mode',
            );
            instructions.push({
              ...nextBase(file.filename, lineNumber),
              type: 'hud_mode',
              mode,
            });
            break;
          }

          case 'bgm': {
            const rawId = positional[0];
            if (!rawId) {
              issues.push({
                severity: 'error',
                file: file.filename,
                line: lineNumber,
                message: '@bgm requires a track id or "stop"',
                raw: rawLine,
              });
              break;
            }
            const id = rawId === 'stop' || rawId === 'none' ? null : rawId;
            const fade = parseNumberAttr(attrs.fade, 800);
            const volume = parseNumberAttr(attrs.volume, 1.0);
            instructions.push({
              ...nextBase(file.filename, lineNumber),
              type: 'bgm',
              id,
              fade,
              volume,
            });
            break;
          }

          case 'se': {
            const first = positional[0];
            if (!first) {
              issues.push({
                severity: 'error',
                file: file.filename,
                line: lineNumber,
                message: '@se requires an id, "stop <id>", or "stop_all"',
                raw: rawLine,
              });
              break;
            }
            if (first === 'stop_all' || (first === 'stop' && !positional[1])) {
              instructions.push({
                ...nextBase(file.filename, lineNumber),
                type: 'se',
                action: 'stop_all',
                id: null,
                loop: false,
                volume: 1.0,
              });
            } else if (first === 'stop') {
              instructions.push({
                ...nextBase(file.filename, lineNumber),
                type: 'se',
                action: 'stop',
                id: positional[1],
                loop: false,
                volume: 1.0,
              });
            } else {
              instructions.push({
                ...nextBase(file.filename, lineNumber),
                type: 'se',
                action: 'play',
                id: first,
                loop: parseBoolAttr(attrs.loop, false),
                volume: parseNumberAttr(attrs.volume, 1.0),
              });
            }
            break;
          }

          case 'voice': {
            const path = positional[0];
            if (!path) {
              issues.push({
                severity: 'error',
                file: file.filename,
                line: lineNumber,
                message: '@voice requires a relative audio path',
                raw: rawLine,
              });
              break;
            }
            instructions.push({
              ...nextBase(file.filename, lineNumber),
              type: 'voice',
              path,
            });
            break;
          }

          case 'effect': {
            const rawType = positional[0];
            if (!rawType) {
              issues.push({
                severity: 'error',
                file: file.filename,
                line: lineNumber,
                message: '@effect requires an effect type',
                raw: rawLine,
              });
              break;
            }
            const effectType = parseEnumAttr(
              rawType,
              VALID_EFFECT_TYPES,
              'flash',
              issues,
              file.filename,
              lineNumber,
              rawLine,
              '@effect type',
            );
            const duration = parseNumberAttr(attrs.duration, 500);
            instructions.push({
              ...nextBase(file.filename, lineNumber),
              type: 'effect',
              effectType,
              duration,
            });
            break;
          }

          case 'wait': {
            const ms = parseNumberAttr(positional[0] ?? attrs.ms, 500);
            instructions.push({
              ...nextBase(file.filename, lineNumber),
              type: 'wait',
              ms: Math.max(0, ms),
            });
            break;
          }

          case 'set': {
            const mutation = parseMutation(argStr);
            if (!mutation) {
              issues.push({
                severity: 'error',
                file: file.filename,
                line: lineNumber,
                message: `Invalid @set expression: "${argStr}"`,
                raw: rawLine,
              });
              break;
            }
            instructions.push({
              ...nextBase(file.filename, lineNumber),
              type: 'set',
              mutation,
            });
            break;
          }

          case 'toast': {
            const text = positional[0] ?? attrs.text ?? '';
            const toastType = parseEnumAttr(
              attrs.type,
              VALID_TOAST_TYPES,
              'info',
              issues,
              file.filename,
              lineNumber,
              rawLine,
              '@toast type',
            );
            instructions.push({
              ...nextBase(file.filename, lineNumber),
              type: 'toast',
              text,
              toastType,
            });
            break;
          }

          case 'goto': {
            const target = positional[0];
            if (!target) {
              issues.push({
                severity: 'error',
                file: file.filename,
                line: lineNumber,
                message: '@goto requires a scene id target',
                raw: rawLine,
              });
              break;
            }
            instructions.push({
              ...nextBase(file.filename, lineNumber),
              type: 'goto',
              target,
            });
            break;
          }

          case 'ending': {
            instructions.push({
              ...nextBase(file.filename, lineNumber),
              type: 'ending',
              title: attrs.title ?? positional[0] ?? 'DEMO COMPLETE',
              subtitle: attrs.subtitle ?? positional[1] ?? '',
            });
            break;
          }

          case 'choice': {
            const options: ChoiceOption[] = [];
            let j = i + 1;
            while (j < lines.length) {
              const optRaw = lines[j];
              const optTrim = optRaw.trim();
              if (!optTrim || optTrim.startsWith('#') || optTrim.startsWith('//')) {
                // Peek ahead: only skip blank/comment if another option follows
                let peek = j + 1;
                while (
                  peek < lines.length &&
                  (!lines[peek].trim() ||
                    lines[peek].trim().startsWith('#') ||
                    lines[peek].trim().startsWith('//'))
                ) {
                  peek++;
                }
                if (peek < lines.length && /^\s*-\s+/.test(lines[peek])) {
                  j++;
                  continue;
                }
                break;
              }
              if (!/^\s*-\s+/.test(optRaw)) break;
              const parsed = parseChoiceLine(
                optRaw,
                options.length,
                file.filename,
                j + 1,
                issues,
              );
              if (parsed) options.push(parsed);
              j++;
            }

            if (options.length === 0) {
              issues.push({
                severity: 'error',
                file: file.filename,
                line: lineNumber,
                message: '@choice block has no valid option lines',
                raw: rawLine,
              });
            } else {
              instructions.push({
                ...nextBase(file.filename, lineNumber),
                type: 'choice',
                options,
              });
            }
            i = j;
            continue;
          }

          default: {
            issues.push({
              severity: 'warning',
              file: file.filename,
              line: lineNumber,
              message: `Unknown command "@${cmd}"`,
              raw: rawLine,
            });
            break;
          }
        }

        i++;
        continue;
      }

      // Dialogue or narration line
      const colonIdx = findSpeakerColon(trimmed);
      if (colonIdx !== -1) {
        const rawSpeaker = trimmed.slice(0, colonIdx).trim();
        const text = trimmed.slice(colonIdx + 1).trim();
        const tagMatch = rawSpeaker.match(/^(.+?)\s*[（(]([^）)]+)[）)]\s*$/);
        const speaker = tagMatch ? tagMatch[1].trim() : rawSpeaker;
        const tag = tagMatch ? tagMatch[2].trim() : null;
        const { speakerId, accent } = resolveSpeakerInfo(speaker);
        const isComms = Boolean(tag && tag.includes('耳麦'));
        const isOS = Boolean(tag && /(^|[^a-zA-Z])OS([^a-zA-Z]|$)/i.test(tag));
        const isWhisper = Boolean(
          tag &&
            (tag.includes('气音') ||
              tag.includes('低声') ||
              tag.includes('耳语') ||
              tag.includes('小声')),
        );

        instructions.push({
          ...nextBase(file.filename, lineNumber),
          type: 'dialogue',
          speaker,
          speakerId,
          tag,
          isComms,
          isOS,
          isWhisper,
          accent,
          text,
        });
      } else {
        instructions.push({
          ...nextBase(file.filename, lineNumber),
          type: 'dialogue',
          speaker: null,
          speakerId: null,
          tag: null,
          isComms: false,
          isOS: false,
          isWhisper: false,
          accent: NARRATION_ACCENT,
          text: trimmed,
        });
      }

      i++;
    }
  }

  return {
    instructions,
    scenes,
    sceneOrder,
    issues,
    fileCount: sorted.length,
  };
}
