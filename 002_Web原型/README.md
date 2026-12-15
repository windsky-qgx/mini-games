# 把猫堵住 · Web 原型

> 「多端小游戏集合」的第一个作品：在六边形棋盘上放灌木，把想逃到边缘的橘猫围住——你堵一格，猫走一步。

## 🎮 在线试玩

**<http://101.42.0.153/>**

手机 / 电脑浏览器直接打开即可玩，无需下载、无需登录。

| 游戏页 | 首页 |
| --- | --- |
| ![游戏页](screenshots/game.png) | ![首页](screenshots/home.png) |
| **地图选择** | **结算** |
| ![地图选择](screenshots/maps.png) | ![结算](screenshots/result.png) |

<sub>截图取自线上版本，390×844 手机视口（2x）。</sub>

## 怎么玩

- 点一个空格放一丛灌木；你放一格，猫就走一步（它会朝棋盘边缘跑，偶尔也会走神）
- 把猫通往边缘的路全部堵死 → 你赢；猫跑到外圈深绿色的格子上 → 猫逃跑
- **4 张地图**：六边形·小（91 格）、心形（95 格）、星形（97 格）、猫头形（101 格）
- 每局可以**撤销** 1 次；按步数与用时评 **1~3 星**，有得分与全局连胜；刷新页面可「继续上一局」
- 对局底部有**撤销**和**音效开关**按钮；桌面端支持键盘：方向键移动光标、空格 / Enter 落子、Z 撤销、Esc 暂停

## 后续规划

这个项目是「多端小游戏集合」的第一款，接下来会：

- **开发更多小游戏**：都会收进同一个仓库（`mini-games`），共用一套设计语言与基础设施
- **多端实现**：Web 原型验证玩法后，逐步落地到 **移动 App（Android / iOS）与微信小程序** 等多端。
  为此 `src/core/` 的规则、棋盘与 AI 全部写成零 DOM 依赖的纯 TypeScript 模块，可直接复用
- 通用能力（规则引擎、计分、本地存储、音效合成、测试与离线模拟脚本）会在后续小游戏之间沉淀复用

产品需求文档见 [`../001_产品PRD/01-把猫堵住/把猫堵住-PRD.md`](../001_产品PRD/01-把猫堵住/把猫堵住-PRD.md)（玩法规则、界面、技术方案、验收清单）。

## 技术栈

- Vite + TypeScript（strict），零运行时依赖
- 渲染：内联 SVG（棋盘、橘猫、灌木、图标全部程序绘制，无外部图片 / 字体 / 音频请求）
- 存储：localStorage（无账号、无后端、无第三方统计）
- 音效：Web Audio API 程序合成（无音频文件、无背景音乐）

## 快速开始

```bash
npm install
npm run dev        # 本地开发 http://localhost:5173
npm run build      # 类型检查 + 生产构建 → dist/
npm run preview    # 预览 dist/
```

部署：`dist/` 是纯静态产物。当前线上版本部署在自有腾讯云服务器（Nginx 静态托管 `/var/www/blockcat`，
地址 <http://101.42.0.153/>）；也可以直接托管到任意静态托管平台（Cloudflare Pages / GitHub Pages 等）。

## 测试与校验

```bash
npm test                # 核心规则单元测试（Vitest，41 项）
npm run test:coverage   # 单元测试 + 覆盖率（仅统计 src/core）
npm run e2e             # Playwright 端到端测试（复用系统 Edge，需先 npm run build）
npm run simulate        # 离线模拟校准参考步数（默认每图 1000 局，可加局数：npm run simulate -- 2000）
```

- E2E 针对生产构建（`vite preview`，端口 4173）运行；其中一个用例通过 `addInitScript` 固定
  `Math.random` / `Date.now` 来固定对局种子，再按 `scripts/find-win.ts` 离线搜出的必胜序列点击。
- `e2e-shots/` 为 E2E 生成的界面截图（不入库，已 `.gitignore`）；README 用的截图放在 `screenshots/`。

## 目录结构

```
src/
  core/                纯 TS，零 DOM 依赖（后续 App / 小程序可直接复用）
    geometry.ts        轴向坐标、6 方向、像素换算
    board.ts           棋盘索引：cells / neighbors / isEdge / catStart
    maps.ts            4 张地图（正六边形 R5 + 心形/星形/猫头形轮廓）+ 校准数值
    rules.ts           纯函数规则：堵死判定、落子、猫 AI、撤销、星级/得分、快照序列化
    config.ts          SCORE 计分常量、CAT_WEIGHTS 猫走位权重
  ui/
    app.ts             屏幕路由（首页/地图/对局/结算/设置）、弹窗、记录与设置
    game.ts            对局屏：回合驱动、动画时序、计时、撤销、暂停、键盘、快照
    boardSvg.ts        棋盘 SVG 视图（BoardView）与缩略图
    catArt.ts          橘猫插画（idle / pout / happy）
    icons.ts           内联 SVG 图标
    audio.ts           Web Audio 合成音效
    storage.ts         localStorage 封装（bc.* 键，异常时降级内存）
    logs.ts            本地事件日志（bc.logs，环形 300 条，导出 JSON）
    util.ts            escapeHtml / formatTime / randomSeed
  styles/              按功能拆分的样式模块（base / controls / home / maps / game / result / overlays / animations）
  main.ts              入口
screenshots/           README 展示用的界面截图（来自线上版本）
scripts/
  simulate.ts          离线模拟：胜率、胜利步数分布、参考步数
  find-win.ts          给定固定随机源，离线搜出一条必胜落子序列（供 E2E）
tests/
  maps.test.ts / rules.test.ts / snapshot.test.ts   单元测试（Vitest）
  e2e/app.spec.ts                                   端到端测试（Playwright）
```

## 关键设计（改代码前先看）

- **猫 AI 不是完美最短路**：离线实验证明确定性最短路猫的玩家胜率为 0%（每回合只能堵 1 格，猫
  在离边缘 1 步时总有 ≥2 个出口）。现采用「带边缘倾向的随机贪心」：更近权重 6 / 等距 3 / 更远 1
  （`CAT_WEIGHTS`），随机数由 mulberry32（`GameState.rngState`，存入快照）产生，保证
  「同地图 + 同种子 + 同操作序列」可复现。改权重前先跑 `npm run simulate` 看胜率。
- **堵死判定**在玩家落子后、猫移动前立即执行（`placeBlock` 内 `isTrapped`）；猫到达边缘即在
  `moveCat` 里置 `lost`。
- **地图校准值**（`maps.ts` 的 `refSteps / baseScore / difficultyLabel`）来自 `npm run simulate`
  的 2000 局基准结果，改地图或权重后要重新校准并同步 PRD 3.3 / 3.6。
- **边缘格**统一定义为「棋盘内相邻格数 < 6」，正六边形与异形轮廓共用同一规则。
- **异形地图**由固定参数的形状判定（心形隐式曲线、五角星多边形、椭圆+双耳）生成固定格子集合，
  没有随机成分。
- **撤销**：每局 1 次，回退完整一回合（障碍 + 猫 + 步数），不影响星级 / 得分 / 连胜；`rngState`
  不回退。
- **计分**：`baseScore + max(0, refSteps − steps) × 10 + clamp(refSeconds − seconds, 0, 60)`；
  星：`steps ≤ refSteps` 3★，`≤ 1.3 × refSteps` 2★，其余 1★；失败 0 分 0★。
- **连胜**：全局，任意地图获胜 +1、失败（含暂停中重新开始 / 返回地图选择）清零。
- **本地存储键**：`bc.settings` / `bc.records` / `bc.streak` / `bc.snapshot` / `bc.logs`。
- **对局快照**：每回合结束、撤销后写入；刷新/重开后首页与地图选择页可「继续上一局」；结算或
  放弃时清除。快照恢复走 `restoreSnapshot()` 的完整校验。
- **键盘**：方向键（← 西 / → 东 / ↑ 东北 / ↓ 西南）移动光标，空格或 Enter 落子，Z 撤销，Esc 暂停。
- **对局内音效开关**：对局界面底部（撤销按钮旁）有音效开关按钮，与设置页、暂停弹窗共享 `bc.settings.soundOn`。
- **设计令牌**在 `src/styles/base.css` 顶部 `:root`；文字颜色对比度均 ≥ 4.5:1；动画只使用
  transform / opacity 等合成友好属性，并响应 `prefers-reduced-motion`。

## 更新日志

- v2.2（2026-12-16）：移除六边形 R6 / R7（只保留 4 张地图）；对局底部新增音效开关按钮；PRD 改为固定文件名
  `把猫堵住-PRD.md`（版本号写在文档内，历史交给 git 提交记录）；部署到自有腾讯云服务器；README 增加在线试玩地址、界面截图与后续多端规划。
- v2.1（2026-12-15）：完成 PRD v2.1 全部 P0 + P1（含键盘操作）功能；猫 AI 改为 6:3:1 加权随机；
  回填 6 张地图校准值；单元测试 41 项（core 覆盖率 ~98%）、E2E 7 项全部通过。
