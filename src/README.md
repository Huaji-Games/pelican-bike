# 实现说明

整个项目是 pnpm monorepo，代码按职责拆成四个包：

```text
src/
├── shared/                # 协议类型、Socket.IO 事件签名、涂装目录、赛道展开逻辑
│   └── src/
│       ├── types.ts       # 房间、玩家、输入、快照、地图数据结构
│       ├── events.ts      # ClientToServer / ServerToClient 事件定义
│       ├── outfits.ts     # 鹈鹕与自行车的 6 套配色定义
│       └── environment.ts # 周期陷阱相位、背景帧计算
├── backend/               # Fastify + Socket.IO + Matter.js 权威服务端
│   ├── maps/              # 6 条赛道 JSON（coast-01~03, woods-01~03）
│   └── src/
│       ├── index.ts       # Fastify 入口：/api/health、/api/maps、静态托管、Socket.IO
│       ├── rooms/         # RoomManager（建房/重连 token）与 Room（状态机、60Hz 循环）
│       ├── network/       # handlers.ts：Socket.IO 事件路由与参数校验
│       └── game/          # config.ts（物理参数）、maps.ts（加载地图）、simulation.ts（物理模拟）
├── frontend/              # SvelteKit SSG + Svelte 5 + Phaser 3
│   └── src/
│       ├── routes/        # 首页 /、大厅 /lobby、对局 /game、外观 /appearance
│       └── lib/
│           ├── state/     # game.ts（房间与快照 store）、appearance.ts（本地涂装记忆）
│           ├── net/       # socket.ts（Socket.IO 客户端与 ACK 封装）
│           ├── game/      # GameScene.ts（Phaser 场景与插值）、障碍/背景/追兵绘制
│           ├── audio/     # WebAudio 程序化背景音乐与音效合成
│           └── components/# Hud、Controls、CoursePicker、OutfitPicker、ResultModal
└── tui/                   # 独立的 Telnet 终端跑酷服务
    └── src/               # index.ts、telnet.ts、world.ts、game.ts、screen.ts、i18n.ts
```

## 运行与数据流

生产环境下由 `backend` 单进程兜底一切：Fastify 直接托管 `frontend/dist` 里的预渲染静态页（`/lobby`、`/game` 等无后缀路径自动映射到对应 `.html`），同时挂着 `/api/maps` 和 Socket.IO。

一局游戏的数据流向很简单：

1. 客户端只发操作意图（`game:input`），本地不跑物理。
2. 服务端 `Room` 用固定 `1/60s`（60 Hz）步长推进各自独立的 Matter.js 世界，每 3 步（20 Hz）向房间广播一份 `GameSnapshot`。
3. 客户端 `GameScene` 拿到前后两帧快照后做约 `55 ms` 的线性/最短弧插值渲染，同时根据 `snapshot.activity` 点亮队友的操作指示灯。

## 房间与同步细节

- **角色隔离与防卡键**：`handlers.ts` 按玩家当前角色过滤 `game:input`，越权动作直接丢弃。前端在按下、松开时立刻发包，按住时每 `100 ms` 补发一次；服务端超过 `600 ms` 没收到更新就自动清空该输入，切后台或断网不会卡死按键。
- **跳跃边沿判定**：`jump` 只认新按下边沿，且必须满足轮子/支撑着地、冷却结束才能触发，按住空格不放不会连跳。
- **断线重连**：建房/进房返回的 `SessionInfo` 带有一个临时 `token`。玩家断线后保留 `15 s` 宽限期（对局和追兵不暂停），重连发 `session:resume` 就能恢复身份并补发当前倒计时/快照/结算状态。
- **单进程限制**：房间和物理世界都放在内存 `Map` 里，没有外部存储，所以生产不能开 cluster。

## 物理模拟与手感设计

核心逻辑在 [`backend/src/game/simulation.ts`](backend/src/game/simulation.ts)，所有可调数值都在 [`backend/src/game/config.ts`](backend/src/game/config.ts)。

- **驱动（脚）**：接地时按坡面切线方向做有限加速度的速度控制（不是纯真实轮胎摩擦模型，容错更好）。只有轮子压在路面或障碍上才算有效着地，车架蹭墙不算，所以按住油门硬顶爬不过墙；松手后自然滑行，下坡会加速并按前进方向限速（不影响起跳竖直速度）。
- **重心（身体）**：`lean` 在 `-1`（后仰）到 `+1`（前倾）之间连续变化，松键停在原地不自动回中。上下坡会按坡度曲线给重心施加持续拖拽；空中允许小幅修正，但锁了最大角速度，按死方向键也不会把车转翻。
- **起跳（嘴）**：在车头支撑处施加冲量并附带一点抬头旋转。起跳直接和 `lean` 联动——直立（`lean = 0`）跳得最高（约 `140 px`，用于过高墙），前倾/后仰用部分高度换水平距离（用于跨尖刺和宽断崖）。
- **卡墙回退**：顶在墙上如果在 `700 ms` 窗口内净前进小于 `14 px`（按窗口净位移算，避免原地起跳骗过判定），自动往后退回 `190 px` 重新助跑。
- **助跑台复活**：头部撞地、持续倾覆、踩刺或掉坑只算“死亡”不算输，画面定格 `1 s` 并标出原因，随后在死亡点后方约 `600 px` 处寻找合法的助跑台复活（确保身后有连续路面、身前不紧贴悬崖或障碍；宽崖前还会校验能否攒够起跳速度）。只有被海啸或恶狼追上才算输。
- **炸弹与周期陷阱**：炸弹撞到会把车炸飞一段（`blasted` 期间禁用操作，但不判死）；海浪和荆棘按 `environment.ts` 里的周期参数做前后端一致的预警与碰撞判定。

## 前端渲染、涂装与音频

- **Phaser 动态加载**：Phaser 仅在进入 `/game` 后于浏览器端动态导入，保证 SvelteKit 静态预渲染不触碰浏览器 API。
- **多人拼装涂装**：涂装色板定义在 [`shared/src/outfits.ts`](shared/src/outfits.ts)。玩家在大厅或 `/appearance` 选好后经 `player:outfit` 同步到房间，对局开始时 `GameScene` 按三人各自的配色实时烘焙纹理——脚管腿与后轮、身体管羽毛与车架、嘴管喙与前轮。深色涂装会自动切浅色描边，防止轮廓糊在轮胎上。
- **零素材 WebAudio**：[`frontend/src/lib/audio/`](frontend/src/lib/audio/) 用 WebAudio API 现场合成菜单/对局两首循环 BGM 和所有动作音效，没有音频文件。受浏览器自动播放策略限制，音频上下文在首次点击或按键时才初始化；音乐与音效分两条总线独立开关，偏好存 `localStorage['pelicant.audio']`。
- **移动端适配**：HUD 做了 `env(safe-area-inset-*)` 安全区留白，上排状态/退出栏（`z-index: 3`）盖在全屏触控操作层（`z-index: 1`）之上，右上角退出区不拦截点击，避免横屏按住加速时点不到退出键。

## 终端跑酷模式（`src/tui`）

`src/tui` 是完全独立的 Node.js TCP/Telnet 服务，不和网页共用代码状态或进程：

- 用 ANSI 转义序列输出固定 `80×24` 真色画面，兼容中文双宽字符，按 `L` 可实时切换中英文。
- 支持无限流（浪头追赶 + 吃鱼连击 + 遗物三选一 + 5 种生态轮换）和 `300 / 600 / 1000 m` 固定距离赛。
- 同服在线的玩家共享一条赛道，其他连接会以幽灵车形式出现，跟车可加速，距离过近会互撞减速。

## 测试与调试工具

- `tests/`：`pnpm test` 跑后端单元测试与回归测试，覆盖物理联动、起跳高度实测、赛道可达性、追兵速度、涂装同步、手机横屏退出区坐标判断以及 TUI 逻辑。
- `scripts/course-driver.mjs`：一套简单的自动驾驶脚本（按坡度控油门、基础平衡、障前起跳），被三个地方复用：
  - `pnpm sweep`（`scripts/course-sweep.mjs`）：直接驱动后端物理跑完 6 条赛道，验证每张图都真的能骑过去。
  - `pnpm bots`（`scripts/bots.mjs`）：开发时单人联机补位用，自动补齐剩下两个角色并开局。
  - `pnpm smoke`（`scripts/smoke.mjs`）：拉起三个真实 Socket.IO 客户端跑完整局，做端到端联机回归。
