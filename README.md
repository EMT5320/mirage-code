# 《MIRAGE☆CODE（幻影暗号＊秘密的放学后）》

> 一款柚子社风格的近未来校园特工 Galgame（视觉小说）原创企划与 Demo 工程。

## 项目简介

- **题材定位**：近未来校园特工 / 轻科幻谍战喜剧 / 高甜纯爱日常
- **核心反差**：白天是普通高中生与高岭之花，放学后切换高科技特工身份；互相隐瞒马甲执行秘密任务，在贴贴潜伏、课堂无线耳麦拌嘴和“假扮情侣”潜入行动中频频掉马动心。
- **当前阶段**：Demo v0.1 已完成（完整 3 幕 + 3 条分支剧本、自研 Vite + React + TS 轻量 AVG 引擎、全部 5 张背景 / 2 张储物柜双差分 CG / 5 位角色 22 张透明立绘 / 12 枚原创 UI SVG 与内置合成 BGM/SE 均已就绪）

## 快速启动试玩

- **在线试玩（GitHub Pages）**：<https://emt5320.github.io/mirage-code/>
- **本地开发启动**：

```bash
cd game
npm install
npm run dev
```

打开终端输出的地址（默认 `http://127.0.0.1:5173`）即可直接游玩。

- **常用操作**：点击舞台 / `Space` / `Enter` 推进对话；`Ctrl` 按住快进；滚轮上滑打开对话回看；右键或 `H` 隐藏界面赏图；`Esc` 打开设置或关闭弹窗。
- **常用校验命令**：
  - 剧本语法与资产校验：`cd game && npm run check-script`
  - 生产构建（保留原 PNG）：`cd game && npm run build`
  - 网页瘦身构建（自动将 `game/dist/` 图片转为 WebP）：`cd game && npm run build:web`
  - 美术资产处理与自检：`python3 tools/process_assets.py --sprites-only --update-manifest --check`

## 工作区目录结构

```text
mirage-code/
├── README.md                       # 项目总览与开发里程碑
├── docs/                           # 企划与技术设计文档
│   ├── 01_world_and_story.md       # 世界观、核心机制与全篇章剧情架构
│   ├── 02_characters.md            # 全角色设定圣经（人设、配色、立绘与差分表、生图锚点）
│   ├── 03_demo_architecture.md     # Demo 全面实现方案（技术栈、架构、美术/音频管线、里程碑）
│   └── archive/                    # 早期备选创意归档（如初版旧物铺设定）
├── story/                          # 独立于引擎的纯文本剧本资产
│   ├── samples/                    # 已完成的示范试写台本
│   └── prologue/                   # Demo 序章～第一章正式剧本目录
├── assets/                         # 游戏美术与音频资产（统一按资产清单索引）
│   ├── manifests/                  # asset_manifest.json（Demo 资产总表与状态追踪）
│   ├── characters/                 # 角色立绘（shio / rino / mahiru / reina / ren）
│   ├── backgrounds/                # 场景背景图
│   ├── cg/                         # 事件 CG
│   ├── audio/                      # bgm / se / voice
│   └── ui/                         # UI 图标、Logo 与特效素材
└── game/                           # 游戏客户端代码目录（确认引擎方案后初始化）
```

## 快速导航

- 企划总纲：[docs/01_world_and_story.md](docs/01_world_and_story.md)
- 角色设定圣经：[docs/02_characters.md](docs/02_characters.md)
- Demo 实现方案：[docs/03_demo_architecture.md](docs/03_demo_architecture.md)
- 美术与 UI 视觉规范：[docs/04_art_and_ui_direction.md](docs/04_art_and_ui_direction.md)
- 剧本 DSL 语法契约：[docs/05_script_dsl.md](docs/05_script_dsl.md)
- 资产清单：[assets/manifests/asset_manifest.json](assets/manifests/asset_manifest.json)
- 试写台本样章：[story/samples/sample_scenes.md](story/samples/sample_scenes.md)
