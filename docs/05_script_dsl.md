# MIRAGE☆CODE Script DSL Contract (v0.1)

Scripts live in `story/prologue/*.txt`, loaded in sorted filename order:
- `01_act1_day.txt`
- `02_act2_night.txt`
- `03_act3_channel.txt`
- `04_branches.txt`
- `05_epilogue.txt`

## Syntax Rules
- Blank lines and lines starting with `#` or `//` are ignored.
- Commands start with `@`.
- Attributes support `key=value` or `key="quoted value with spaces"`.
- Every executable instruction gets a deterministic `nodeId` (`${sceneId}:${index}`).

## Commands
- `@scene <id> "<title>" [chapter="<subtitle>"]` — Declares a scene jump target.
- `@bg <id|none> [fade=600] [filter=none|dim|blur|night_tint|hologram]` — Switches background (clears active CG unless `keep_cg=true`).
- `@cg <id|none> [transition=fade|flash|crossfade] [duration=600] [zoom=1.0]` — Shows or hides an event CG. Unlocks `<id>` in persistent CG gallery.
- `@char <id> [outfit=uniform] [expr=normal] [pos=center] [anim=none] [fx=none] [scale=1.0]`
  - `pos`: `far_left | left | center | right | far_right`
  - `anim`: `none | hop | shake | nod | slide_in | fade_in | bounce | shrink`
  - `fx`: `none | blush | steam | sweat | exclaim | question | sparkle | anger`
  - Omitting `outfit`, `expr`, or `pos` on an already-visible character preserves its previous value.
- `@char_hide <id|all> [anim=fade_out|slide_out]` — Removes character(s) from stage.
- `@char_anim <id> <anim> [fx=keep]` — Plays animation (and optional FX) on a visible character.
- `@char_fx <id> <fx|none>` — Sets/clears FX sticker on a visible character.
- `@comms open <id> [expr=normal] [outfit=uniform] [slot=right] [label=""]` — Opens bone-conduction comms overlay window (`slot`: `left | right`).
- `@comms expr <id> <expr> [anim=none]` — Updates comms window expression.
- `@comms close <id|all>` — Closes comms window(s).
- `@hud_msg from="<sender>" [code="<codename>"] [accent="#7FB8E8"] "<message>"` — Displays AR encrypted message notification banner.
- `@hud_mode <normal|briefing|stealth|alert>` — Sets subtle screen HUD overlay mode.
- `@bgm <id|stop> [fade=800] [volume=1.0]` — Crossfades to BGM track or stops.
- `@se <id|stop> [loop=false] [volume=1.0]` — Plays SE. Use `@se stop <id>` (or `@se stop_all`) to stop looping SE.
- `@voice <relative_path>` — Attaches voice clip path to the next dialogue line.
- `@effect <type> [duration=500]`
  - `type`: `flash | flash_red | shake | shake_heavy | scan | fade_black | curtain_close | curtain_open | spotlight`
- `@wait <ms>` — Timed pause (click skips).
- `@set <key> += <val>` / `@set <key> -= <val>` / `@set <key> = <val>` — Updates state variable (e.g. `affection.shio += 1`, `flag.met_shio = true`). Positive `affection.<id>` triggers affection toast.
- `@toast "<text>" [type=info|affection|intel|unlock]` — Shows unobtrusive toast.
- `@choice` — Followed by indented option lines:
  - `- "<label>" -> goto <scene_id> [affection.shio += 2; flag.route = "shio"] tag="雾岛 汐" accent="#7FB8E8" hint="耳麦救急"`
  - The `[...]` effects block and `tag` / `accent` / `hint` are optional.
- `@goto <scene_id>` — Unconditional jump.
- `@ending [title="DEMO COMPLETE"] [subtitle="..."]` — Opens the Demo Epilogue / Next Episode Preview screen.

## Dialogue & Narration
- Dialogue line: `<Speaker>: <text>` (both `:` and `：` accepted).
  - Optional tag in fullwidth or ASCII parentheses: `神代 朔（OS）`, `神代 朔（气音）`, `浅仓 璃乃（耳麦）`, `雾岛 汐（耳麦 / 破音）`, `Silver`, `门外保安（远声）`.
  - If tag contains `耳麦`, that speaker's comms window highlights with an active waveform and subtle voice-link badge.
  - If tag contains `OS`, dialogue renders in subtle inner-thought styling (lighter tint / italic or soft prefix).
- Narration line: any non-command, non-comment line without a speaker prefix (no `:` / `：` before the first `「`).

## Known Character Speaker Mapping
- `雾岛 汐` / `Silver` / `雾岛会长` -> `shio` (`#7FB8E8`)
- `浅仓 璃乃` / `Cipher` -> `rino` (`#8A7CF6`)
- `橘 真昼` / `Flash` -> `mahiru` (`#F5A623`)
- `绯宫 玲奈` / `绯宫老师` / `Queen` -> `reina` (`#D94B6E`)
- `佐伯 莲` -> `ren` (`#5CC27E`)
- `神代 朔` / `Rook` -> `saku` (`#4A90D9`)
- Others (e.g. `数学老师`, `门外保安`, `手机萌音播报`) -> `npc` (`#94A3B8`)

## Canonical Asset IDs
- **Backgrounds**: `bg_title_island`, `bg_safehouse_morning`, `bg_classroom_day`, `bg_infirmary_secret`, `bg_server_night`
- **CG**: `cg_locker_mask`, `cg_locker_blush`
- **Characters**:
  - `shio`: `uniform` (`normal`, `smile`, `shy`, `panic`), `agent` (`serious`, `smug`, `shy`, `panic`)
  - `rino`: `uniform` (`normal`, `smug`, `sleepy`, `shy`)
  - `mahiru`: `uniform` (`normal`, `wink`, `shy`)
  - `reina`: `doctor` (`normal`, `tease`, `serious`, `shy`)
  - `ren` (P1, graceful fallback if missing): `uniform` (`normal`, `grin`, `panic`)
- **BGM**: `bgm_title`, `bgm_daily`, `bgm_stealth`, `bgm_comedy`
- **SE**: `se_click`, `se_hover`, `se_bell`, `se_comms_on`, `se_comms_off`, `se_clash`, `se_alarm`, `se_locker_close`, `se_locker_open`, `se_heartbeat`, `se_parfait_alarm`, `se_phone_vibe`, `se_land`, `se_steam`, `se_footstep_stop`, `se_curtain`, `se_affection`, `se_scan`
