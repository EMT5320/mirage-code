import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScriptFiles } from '../src/engine/scriptParser';
import {
  CANONICAL_SE_IDS,
  type AssetManifest,
  type ScriptFileInput,
} from '../src/engine/types';

interface CheckIssue {
  severity: 'error' | 'warning';
  file: string;
  line: number;
  message: string;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const gameDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(gameDir, '..');
const storyDir = path.join(repoRoot, 'story', 'prologue');
const manifestPath = path.join(repoRoot, 'assets', 'manifests', 'asset_manifest.json');

function main(): void {
  if (!fs.existsSync(manifestPath)) {
    console.error(`[check-script] Manifest not found: ${manifestPath}`);
    process.exit(1);
  }
  const manifest = JSON.parse(
    fs.readFileSync(manifestPath, 'utf8'),
  ) as AssetManifest;

  if (!fs.existsSync(storyDir)) {
    console.log(`[check-script] Story directory not found: ${storyDir} (0 files).`);
    process.exit(0);
  }

  const filenames = fs
    .readdirSync(storyDir)
    .filter((f) => f.endsWith('.txt'))
    .sort((a, b) => a.localeCompare(b, 'en'));

  if (filenames.length === 0) {
    console.log(`[check-script] No .txt scripts found in ${storyDir} yet (0 files).`);
    process.exit(0);
  }

  const inputs: ScriptFileInput[] = filenames.map((filename) => ({
    filename,
    content: fs.readFileSync(path.join(storyDir, filename), 'utf8'),
  }));

  const compiled = compileScriptFiles(inputs);

  const bgIds = new Set(manifest.backgrounds.map((b) => b.id));
  const cgIds = new Set(manifest.cg.map((c) => c.id));
  const bgmIds = new Set(manifest.audio.bgm.map((b) => b.id));
  const canonicalSeIds = new Set<string>(CANONICAL_SE_IDS);
  const manifestSeIds = new Set(manifest.audio.se.map((s) => s.id));
  const charMap = new Map(manifest.characters.map((c) => [c.id, c]));

  const issues: CheckIssue[] = compiled.issues.map((i) => ({
    severity: i.severity,
    file: i.file,
    line: i.line,
    message: i.message,
  }));

  let dialogueCount = 0;
  let narrationCount = 0;
  let choiceCount = 0;
  let endingCount = 0;
  const usedCgs = new Set<string>();
  const usedBgs = new Set<string>();
  const usedBgms = new Set<string>();
  const usedSes = new Set<string>();
  const activeCharOutfit = new Map<string, string>();
  const activeCommsOutfit = new Map<string, string>();
  const activeLoopSe = new Map<string, { file: string; line: number }>();

  for (const inst of compiled.instructions) {
    switch (inst.type) {
      case 'dialogue':
        if (inst.speaker) dialogueCount++;
        else narrationCount++;
        break;

      case 'bg':
        if (inst.id) {
          usedBgs.add(inst.id);
          if (!bgIds.has(inst.id)) {
            issues.push({
              severity: 'error',
              file: inst.sourceFile,
              line: inst.lineNumber,
              message: `Unknown background id "${inst.id}"`,
            });
          }
        }
        break;

      case 'cg':
        if (inst.id) {
          usedCgs.add(inst.id);
          if (!cgIds.has(inst.id)) {
            issues.push({
              severity: 'error',
              file: inst.sourceFile,
              line: inst.lineNumber,
              message: `Unknown CG id "${inst.id}"`,
            });
          }
        }
        break;

      case 'char': {
        const meta = charMap.get(inst.id);
        if (!meta) {
          issues.push({
            severity: 'error',
            file: inst.sourceFile,
            line: inst.lineNumber,
            message: `Unknown character id "${inst.id}"`,
          });
          break;
        }
        const defaultOutfit = Object.keys(meta.outfits)[0];
        const outfit =
          inst.outfit ?? activeCharOutfit.get(inst.id) ?? defaultOutfit;
        if (outfit && !meta.outfits[outfit]) {
          issues.push({
            severity: 'error',
            file: inst.sourceFile,
            line: inst.lineNumber,
            message: `Unknown outfit "${outfit}" for character "${inst.id}"`,
          });
        } else if (outfit) {
          activeCharOutfit.set(inst.id, outfit);
          if (inst.expr && !meta.outfits[outfit].expressions.includes(inst.expr)) {
            issues.push({
              severity: 'warning',
              file: inst.sourceFile,
              line: inst.lineNumber,
              message: `Unknown expression "${inst.expr}" for "${inst.id}/${outfit}" (valid: ${meta.outfits[outfit].expressions.join(', ')})`,
            });
          }
        }
        break;
      }

      case 'char_hide':
        if (inst.id === 'all') {
          activeCharOutfit.clear();
        } else {
          if (!charMap.has(inst.id)) {
            issues.push({
              severity: 'warning',
              file: inst.sourceFile,
              line: inst.lineNumber,
              message: `Unknown character id "${inst.id}" in @char_hide`,
            });
          }
          activeCharOutfit.delete(inst.id);
        }
        break;

      case 'char_anim':
      case 'char_fx':
        if (!charMap.has(inst.id)) {
          issues.push({
            severity: 'warning',
            file: inst.sourceFile,
            line: inst.lineNumber,
            message: `Unknown character id "${inst.id}" in @${inst.type}`,
          });
        }
        break;

      case 'comms_open': {
        const meta = charMap.get(inst.id);
        if (!meta) {
          issues.push({
            severity: 'error',
            file: inst.sourceFile,
            line: inst.lineNumber,
            message: `Unknown character id "${inst.id}" in @comms open`,
          });
          break;
        }
        const outfit = inst.outfit ?? Object.keys(meta.outfits)[0];
        if (outfit && !meta.outfits[outfit]) {
          issues.push({
            severity: 'error',
            file: inst.sourceFile,
            line: inst.lineNumber,
            message: `Unknown outfit "${outfit}" for "${inst.id}" in @comms open`,
          });
        } else if (outfit) {
          activeCommsOutfit.set(inst.id, outfit);
          if (!meta.outfits[outfit].expressions.includes(inst.expr)) {
            issues.push({
              severity: 'warning',
              file: inst.sourceFile,
              line: inst.lineNumber,
              message: `Unknown expression "${inst.expr}" for "${inst.id}/${outfit}" in @comms open`,
            });
          }
        }
        break;
      }

      case 'comms_expr': {
        const meta = charMap.get(inst.id);
        if (!meta) {
          issues.push({
            severity: 'error',
            file: inst.sourceFile,
            line: inst.lineNumber,
            message: `Unknown character id "${inst.id}" in @comms expr`,
          });
          break;
        }
        const outfit = activeCommsOutfit.get(inst.id) ?? Object.keys(meta.outfits)[0];
        if (outfit && meta.outfits[outfit] && !meta.outfits[outfit].expressions.includes(inst.expr)) {
          issues.push({
            severity: 'warning',
            file: inst.sourceFile,
            line: inst.lineNumber,
            message: `Unknown expression "${inst.expr}" for "${inst.id}/${outfit}" in @comms expr`,
          });
        }
        break;
      }

      case 'comms_close':
        if (inst.id === 'all') activeCommsOutfit.clear();
        else activeCommsOutfit.delete(inst.id);
        break;

      case 'bgm':
        if (inst.id) {
          usedBgms.add(inst.id);
          if (!bgmIds.has(inst.id)) {
            issues.push({
              severity: 'error',
              file: inst.sourceFile,
              line: inst.lineNumber,
              message: `Unknown BGM id "${inst.id}"`,
            });
          }
        }
        break;

      case 'se':
        if (inst.action === 'stop_all') {
          activeLoopSe.clear();
        } else if (inst.action === 'stop' && inst.id) {
          activeLoopSe.delete(inst.id);
        } else if (inst.action === 'play' && inst.id) {
          usedSes.add(inst.id);
          if (!canonicalSeIds.has(inst.id) && !manifestSeIds.has(inst.id)) {
            issues.push({
              severity: 'error',
              file: inst.sourceFile,
              line: inst.lineNumber,
              message: `Unknown SE id "${inst.id}"`,
            });
          }
          if (inst.loop) {
            activeLoopSe.set(inst.id, {
              file: inst.sourceFile,
              line: inst.lineNumber,
            });
          }
        }
        break;

      case 'goto':
        if (!compiled.scenes[inst.target]) {
          issues.push({
            severity: 'error',
            file: inst.sourceFile,
            line: inst.lineNumber,
            message: `Missing @goto target scene "${inst.target}"`,
          });
        }
        break;

      case 'choice':
        choiceCount++;
        for (const opt of inst.options) {
          if (!compiled.scenes[opt.goto]) {
            issues.push({
              severity: 'error',
              file: inst.sourceFile,
              line: inst.lineNumber,
              message: `Missing @choice target scene "${opt.goto}" (option "${opt.label}")`,
            });
          }
        }
        break;

      case 'ending':
        endingCount++;
        break;

      default:
        break;
    }
  }

  for (const [seId, loc] of activeLoopSe.entries()) {
    issues.push({
      severity: 'warning',
      file: loc.file,
      line: loc.line,
      message: `Looping SE "${seId}" was never stopped with @se stop`,
    });
  }

  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');

  console.log('=== MIRAGE☆CODE Script Check ===');
  console.log(`Files (${filenames.length}): ${filenames.join(', ')}`);
  console.log(`Scenes (${compiled.sceneOrder.length}): ${compiled.sceneOrder.join(', ')}`);
  console.log(
    `Instructions: ${compiled.instructions.length} | Dialogue: ${dialogueCount} | Narration: ${narrationCount} | Total lines: ${dialogueCount + narrationCount}`,
  );
  console.log(
    `Choices: ${choiceCount} | Endings: ${endingCount} | BGs used: ${usedBgs.size} | CGs used: ${usedCgs.size} | BGMs used: ${usedBgms.size} | SEs used: ${usedSes.size}`,
  );
  console.log(`Errors: ${errors.length} | Warnings: ${warnings.length}`);

  for (const issue of issues) {
    const tag = issue.severity === 'error' ? 'ERROR' : 'WARN ';
    console.log(`  [${tag}] ${issue.file}:${issue.line} — ${issue.message}`);
  }

  if (errors.length > 0) {
    process.exit(1);
  }
}

main();
