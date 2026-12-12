# Pelican’t Ride — Windows 交接文档

更新日期：2026-12-09  
仓库位置（Windows）：`E:\HuajiSoup\huajiLAB\messy\pelicant-bike`  
当前用途：三人实时联机合作物理网页游戏，SvelteKit + Fastify + Socket.IO + Matter.js。

---

## 1. 先看这里：环境规则

**这个仓库只能在 Windows 或 WSL 中选择一边安装依赖，不能混用。**

之前出现过：

```text
Error: Cannot find module 'esbuild'
```

原因不是代码，而是 Windows 和 WSL 共用同一个 `E:\...` 目录时，pnpm 在 WSL 里创建的 Linux symlink（`/mnt/e/...`）被 Windows Node 读取，导致 `tsx` 找不到 `esbuild`。

### 推荐的 Windows 初始化流程

在 **PowerShell** 中执行：

```powershell
cd E:\HuajiSoup\huajiLAB\messy\pelicant-bike

Remove-Item -Recurse -Force node_modules -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force src\backend\node_modules -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force src\frontend\node_modules -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force src\shared\node_modules -ErrorAction SilentlyContinue

pnpm install
```

要求：

- Node.js ≥ 22；用户机器上当前是 Node v24.13.0，可用。
- pnpm 12.8.1（根 `package.json` 的 `packageManager`）。
- 如果 `pnpm` 不存在，先安装：

```powershell
npm install -g pnpm@12.8.1
```

**以后不要再用 WSL 对这个目录执行 `pnpm install`。**  
如果之后要回 WSL 开发，先删掉 Windows 的 `node_modules`，再在 WSL 重新安装，反之亦然。

---

## 2. 最快启动

### 开发模式（三个终端）

```powershell
# 终端 1：后端 3001
pnpm dev:server

# 终端 2：前端 5173
pnpm dev:web

# 终端 3：调试用 bot
pnpm bots -- --me feet
```

等 Vite 出现：

```text
VITE ... ready
Local: http://localhost:5173/
```

打开 bot 打印的 **dev** 链接：

```text
http://localhost:5173/?room=xxxxxx
```

### 生产模式（两个终端）

```powershell
pnpm build
pnpm start       # 页面、API、Socket.IO 都在 3001
pnpm bots -- --me feet
```

打开 bot 打印的 **prod** 链接（3001），不要打开 5173。

---

## 3. 常用命令

```powershell
pnpm install        # 安装依赖
pnpm test           # 后端 50 项测试
pnpm typecheck      # 后端 tsc + Svelte svelte-check
pnpm build          # 后端 tsup + 前端 SvelteKit static
pnpm start          # 生产运行，默认 3001
pnpm dev:server     # 后端热重载
pnpm dev:web        # Vite 开发服务器
pnpm smoke          # 三客户端端到端联机测试（需后端已启动）
pnpm bots -- --help # bot 参数
```

健康检查：

```powershell
curl.exe http://127.0.0.1:3001/api/health
```

---

## 4. 当前验证基线（WSL 下最后一次完整验证）

| 项目 | 结果 |
|---|---|
| `pnpm install --frozen-lockfile` | 通过 |
| `pnpm test` | 50/50 通过 |
| `pnpm typecheck` | 后端 0 错误；svelte-check 0 errors / 0 warnings |
| `pnpm build` | 通过，生成 `index/lobby/game/result/appearance.html` |
| `pnpm start` | `/` 与 `/api/health` 返回 200 |
| `pnpm smoke` | 三客户端联机 **win，49.6 秒，100%，0 翻车** |
| `pnpm bots -- --roles feet,body,beak` | 三 bot 自动开始，**49.7 秒 win，0 翻车** |
| 人 + bot | 人类选嘴，bot 补脚/身体，准备后 bot 房主正常开始 |

注意：最后一次修改是删除世界内提示标语，只做了 typecheck/build，没有浏览器视觉回归。

---

## 5. 技术栈与架构

| 模块 | 技术 |
|---|---|
| 前端 | SvelteKit 3 + Svelte 5 + Vite + TypeScript + SCSS |
| 游戏渲染 | Phaser 3 |
| 实时通信 | Socket.IO v4 |
| 后端 | Node.js + TypeScript + Fastify |
| 权威物理 | Matter.js（只在服务端） |
| 共享类型 | pnpm workspace `src/shared` |
| 数据 | 内存房间，无数据库/Redis |
| 部署 | Fastify 单进程 + 可选 nginx/Caddy + PM2 fork 单实例 |

关键约定：

- **服务端权威**：客户端只发输入，服务端决定位置、碰撞、跳跃、翻车和胜负。
- 物理 60 Hz；快照 20 Hz；客户端约 55 ms 插值。
- 房间 6 位码，断线 15 秒重连宽限。
- 单实例运行，不能开 PM2 cluster / 多进程，否则内存房间不共享。

---

## 6. 目录速查

```text
product/                         产品设计文档
README.md                        项目说明（含 bot 用法）
HANDOFF.md                       本文档

src/shared/src/
  types.ts                       协议 DTO、角色、地图、快照字段
  events.ts                      Socket.IO 事件与 ACK 类型
  environment.ts                 hazardPhase / sceneryFrame

src/backend/
  maps/mountain-01.json          18000 长手工赛道
  src/index.ts                   Fastify + Socket.IO + 静态资源
  src/config.ts                  环境变量
  src/game/config.ts             物理参数集中地
  src/game/simulation.ts         Matter.js 权威模拟
  src/game/maps.ts               地图加载
  src/rooms/manager.ts           房间、会话、重连 token
  src/rooms/room.ts              房间状态机、60 Hz tick、快照
  src/network/handlers.ts        Socket.IO 事件处理

src/frontend/src/
  routes/+page.svelte            首页
  routes/lobby/+page.svelte      大厅
  routes/game/+page.svelte       游戏页、ResultModal 接入
  routes/result/+page.svelte     旧整页结算（正常流程已不跳转）
  routes/appearance/+page.svelte 外观页（默认涂装，与大厅共享选择）
  lib/game/GameScene.ts          Phaser 场景、快照插值
  lib/game/RegionalObstacles.ts  障碍/坡/断崖绘制（提示文字已删除）
  lib/game/Scenery.ts            背景循环
  lib/game/Chaser.ts             海啸/凶狼追赶视觉
  lib/state/game.ts              房间、重连、快照 store
  lib/state/appearance.ts        外观 localStorage（涂装目录来自 @pelicant/shared）
  lib/components/Hud.svelte      HUD
  lib/components/Controls.svelte 键盘/触控输入
  lib/components/ResultModal.svelte 游戏内结算弹窗
  lib/components/OutfitRail.svelte  外观轮盘（预览页）
  lib/components/OutfitPicker.svelte 大厅涂装色块选择

scripts/
  bots.mjs                       角色调试 bot
  smoke.mjs                      三客户端端到端测试
  course-driver.mjs              bot/smoke 共用的简单驾驶逻辑
```

---

## 7. 当前玩法与最近改动

- 三角色：脚（踩踏）、身体（A/D 前后倾）、嘴（空格戳地跳）。
- 18000 长赛道，沙滩→森林，6 处断崖、20 个地域障碍/陷阱、4 组陡坡。
- 陷阱：冲岸浪周期、荆棘、礁石、漂流木、盘根、倒木等。
- 下坡会增速；高速冲坡会积累失控风险；落地冲击/车头触地/翻车会重置检查点。
- 结算已改为游戏内 `ResultModal`，并有一条客户端统计的高光文案。
- 涂装已接入对局：大厅选色 → `player:outfit` → 房间广播 + 快照按角色下发 → `GameScene` 按配色烘焙纹理。脚决定腿与后轮、身体决定羽毛与车架、嘴决定喙与前轮，三人的选择同时可见；对局开始后不可再改。恢复会话或直接打开 `/lobby` 时，客户端发现房间里的自己与本地选择不一致会补发一次，避免队友一直看到默认配色。
- 最近改动：`RegionalObstacles.ts` 删除了障碍物名称、急降坡提示、断崖提示、冲岸浪状态文字；保留障碍和地形绘制、坡前/断崖箭头。

---

## 8. 调试 Bot 用法

Bot 只连后端，不会启动网页。需要先启动后端。

```powershell
# 你要调试“脚”：bot 补身体和嘴，并创建房间
pnpm bots -- --me feet

# 调试身体
pnpm bots -- --me body

# 调试嘴
pnpm bots -- --me beak

# 加入你自己创建的房间
pnpm bots -- --me feet --room 123456

# 三 bot 全自动
pnpm bots -- --roles feet,body,beak

# 查看参数
pnpm bots -- --help
```

说明：

- `--me` 指定你亲自控制的角色，bot 自动补另外两个。
- 如果房间由 bot 创建，bot 是房主，三人全部准备后自动开始。
- 如果你自己建房并用 `--room` 加入，你是房主，手动开始。
- bot 复用 `scripts/course-driver.mjs`：按坡度踩踏、基础平衡、沟壑/障碍前起跳；不追求智能，只求能跑。
- bot 输出里：

  - `dev` 链接需要 `pnpm dev:web`（5173）在跑。
  - `prod` 链接需要 `pnpm build && pnpm start`（3001）。
  - 未检测到 5173 时脚本会明确提示。

---

## 9. 重要：当前 Git 状态

`git status` 当前大致是：

```text
## main...origin/main [ahead 1, behind 4]

75d5692 (HEAD -> main) chores: tsconfig        # 本地提交，尚未 push
origin/main = b4fbab0                           # 比本地新 4 个提交
```

上游新增了 PR #5（TUI/telnet 单机版）和部署修复；合并前先看：

```powershell
git fetch origin
git log --oneline --decorate HEAD..origin/main
git diff --stat HEAD...origin/main
```

### 尚未提交/暂存的内容

当前有暂存 + 未暂存改动：

- `README.md`：bot 使用说明
- `package.json`：新增 `"bots": "node scripts/bots.mjs"`
- `scripts/bots.mjs`：角色 bot（部分已 `git add`，但工作区还有后续重试/提示修改）
- `src/frontend/src/lib/game/RegionalObstacles.ts`：删除世界内提示文字（未暂存）

查看真实内容差异时不要只看 `git status`，因为工作区大量文件是 **CRLF/LF 行尾差异**：

```powershell
git diff -w --stat
git diff --cached -w --stat
```

`-w` / `--ignore-cr-at-eol` 后才能看出真正的代码改动。

### 建议的整理顺序

1. 先只提交真实功能改动（不要 `git add .`）：

```powershell
git add README.md package.json scripts/bots.mjs
git add src/frontend/src/lib/game/RegionalObstacles.ts
git diff --cached -w
git commit -m "feat: add role debugging bots and remove world hint labels"
```

2. 单独处理行尾（建议加 `.gitattributes`）：

```gitattributes
* text=auto eol=lf
```

然后单独提交一次行尾规范化；不要和上面的功能提交混在一起。

3. 再合并上游：

```powershell
git fetch origin
git merge origin/main
```

如果合并冲突，优先保留上游的 TUI/部署改动，再把本地的 bot 和标签删除改动叠上去。

> 如果你不想整理 Git，至少不要直接 `git add .`，否则会把大量 CRLF 假修改一起提交。

---

## 10. 已知问题 / 下一步

1. **涂装只换配色**：鹈鹕与自行车仍是同一套 rig，皮肤改变的是羽毛、车架、轮毂与描边颜色，没有独立造型或贴图；更换组合时会重新烘焙 5 张 320px 纹理（旧组合会被移除）。
2. **OutfitRail 没有触摸滑动**：页面提示“滑动”，但只实现了 wheel 和点击。
3. **结算弹窗空格键**：`Controls.svelte` 在检查 `disabled` 前就 `preventDefault()`，脚/嘴玩家在结算弹窗里按空格可能无法触发焦点按钮；Enter/点击正常。建议把 disabled 检查提前。
4. **旧 `/result` 页面仍在**：正常流程已用 `ResultModal`，后续可删或保留为兜底。
5. **炸弹没有爆炸击飞**：仍是静态障碍。
6. **断线不会暂停雪崩**：只有 15 秒重连宽限。
7. **物理手感仍需多人调参**：脚是街机速度控制，不是完整轮胎摩擦。
8. **关卡时长未达 2–4 分钟目标**。
9. **没有音效**；已有部分程序化美术和背景循环。
10. **单实例限制**：内存房间，PM2 只能 fork 单进程。

---

## 11. 常见故障

### `Cannot find module 'esbuild'`

Windows/WSL 的 `node_modules` 混用了。按第 1 节删除所有 `node_modules`，在 Windows 重新 `pnpm install`。不要在 WSL 再安装同一目录。

### `localhost:5173` 无法连接

- 没有运行 `pnpm dev:web`。
- 或者你用的是生产模式 `pnpm start`，此时页面在 3001。
- WSL 场景下若 Windows 浏览器访问不到，设置 `FRONTEND_HOST=0.0.0.0` 并用 WSL IP；但当前已切到 Windows，直接 localhost 即可。

### `pnpm bots` 报 `fetch failed`

Bots 连不上后端：

```powershell
curl.exe http://127.0.0.1:3001/api/health
```

- 后端没启动 / 端口不是 3001：用 `--url http://127.0.0.1:<端口>`。
- 现在 bot 会自动重试 5 次，并打印 `ECONNREFUSED` 等具体原因。

### Vite 首次启动很慢

仓库在 `E:\`，Windows 文件系统 + 首次依赖优化可能十几秒到几十秒；等 `VITE ... ready` 即可。

### 端口占用

```powershell
netstat -ano | findstr :5173
netstat -ano | findstr :3001
```

按 PID 用 `taskkill /PID <pid> /F` 结束。

---

## 12. 环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `PORT` | `3001` | 后端端口 |
| `HOST` | `0.0.0.0` | 后端监听地址 |
| `MAX_ROOMS` | `200` | 最大房间数 |
| `ALLOWED_ORIGINS` | 空 | Socket.IO CORS 来源，同源部署可空 |
| `WEB_DIST` | `src/frontend/dist` | 静态产物目录 |
| `FRONTEND_PORT` | `5173` | Vite 端口 |
| `FRONTEND_HOST` | 未设置 | Vite 监听地址 |
| `BACKEND_URL` | 自动拼 `127.0.0.1:3001` | 开发代理目标 |
| `SMOKE_URL` | `http://127.0.0.1:3001` | smoke 测试地址 |
| `BOT_URL` | `http://127.0.0.1:3001` | bot 后端地址（也可用 `--url`） |

---

## 13. 部署现状

- `.github/workflows/deploy.yml`：push `main` 触发，测试/typecheck/build 后 SSH + rsync + PM2。
- `ecosystem.config.cjs`：PM2 **fork 单实例**，默认端口 **3210**，绑定 127.0.0.1。
- 需要 GitHub Secrets：`DEPLOY_HOST`、`DEPLOY_USER`、`SSH_PRIVATE_KEY`、`SSH_KNOWN_HOSTS` 等。
- 尚未实际执行远程部署。
- 上游 `b4fbab0` 还带了部署/TUI 修复，合并后请重新看一遍工作流。

---

## 14. 建议新 Agent 的第一组动作

1. 在 Windows 清理并重装依赖（第 1 节）。
2. 跑 `pnpm test`、`pnpm typecheck`、`pnpm build`，确认基线。
3. 跑 `pnpm dev:server`，`curl.exe http://127.0.0.1:3001/api/health`。
4. 跑 `pnpm bots -- --me feet`，打开 5173 或 3001，确认 bot 补位和自动开始。
5. 整理 Git：只提交真实功能文件，再处理 CRLF，再合并 `origin/main`。
6. 视觉确认障碍/坡上的提示文字确实消失。
7. 再开始新功能；改物理参数看 `src/backend/src/game/config.ts`，改地图看 `src/backend/maps/mountain-01.json`。

---

## 15. 最后提醒

- 不要用客户端 Matter.js 代替服务端权威物理。
- 不要把 PM2 改成 cluster，否则房间状态会分裂。
- 不要在 Windows 和 WSL 之间反复 `pnpm install` 同一个目录。
- 不要直接 `git add .`，先把行尾问题处理干净。
- 当前工作树里的 `scripts/bots.mjs`、`README.md`、`package.json`、`RegionalObstacles.ts` 是最近的真实改动，不要丢弃。