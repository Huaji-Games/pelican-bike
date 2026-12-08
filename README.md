# Pelican’t Ride｜不会骑车的鹈鹕

三人实时联机合作物理网页游戏。三名玩家分别控制同一只鹈鹕自行车的**脚、身体、嘴**，在横版山路上逃离雪崩。

> AI 已经学会了画鹈鹕骑自行车，而三个人类还没学会怎么让它骑起来。

设计文档见 [`product/Pelicant-Ride.md`](product/Pelicant-Ride.md)。

## 当前状态

可运行的灰盒（greybox）版本，已打通完整闭环：

- 创建 / 加入房间（6 位房间码）、选角色、准备、房主开始
- 3 秒倒计时
- 服务端 60 Hz Matter.js 权威物理 + 20 Hz 快照广播
- 脚踩踏、身体前后倾、嘴戳地跳跃
- 雪崩追赶、检查点重置、翻车计数、胜负结算、再来一局
- 断线 15 秒重连宽限与 `session:resume`
- SvelteKit SSG + Phaser 渲染，桌面键盘和手机触控按钮
- 一条手工赛道 `mountain-01`

美术、音效、完整调参尚未开始；物理手感仍是原型值。

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | SvelteKit 3（adapter-static SSG）+ Svelte 5 + Vite + TypeScript + SCSS + Phaser 3 |
| 网络 | Socket.IO v4 |
| 服务端 | Node.js 22+ + TypeScript + Fastify |
| 权威物理 | Matter.js（服务端独立运行） |
| 共享类型 | `src/shared` pnpm workspace |
| 数据 | 内存 Map，无数据库 |

### 关于后端选型

产品文档最初写的是 Express。这里用 **Fastify** 替代 Express（更现代的 TS 支持、内建日志和插件），但**保留 Matter.js + Socket.IO**：

- 保留 Matter.js 可以直接复用文档中的权威物理方案，不必重写物理；
- 服务端仍然只有一个权威状态源，三人看到同一辆车；
- 曾评估过 Go + 自研物理，但物理重写和调参成本明显更高，不适合当前优先级。

## 快速开始

要求 Node.js 22+ 和 pnpm（本仓库使用 pnpm 12；可用 `corepack enable` 自动匹配 `packageManager` 版本）。

```bash
pnpm install
```

开两个终端（端口都可以通过环境变量覆盖，不必改代码）：

```bash
# 终端 1：后端，默认监听 3001（示例：PORT=8080 pnpm dev:server）
pnpm dev:server

# 终端 2：前端，默认监听 5173；/api 与 /socket.io 代理到后端
# 默认代理 http://127.0.0.1:3001，也会自动跟随后端 PORT
pnpm dev:web
```

打开 <http://localhost:5173>，用三个浏览器窗口（或无痕窗口）分别创建 / 加入房间。

### 生产构建

```bash
pnpm build   # 构建后端 dist + 前端 dist
pnpm start   # 单进程提供静态页面、API 和 WebSocket
```

`pnpm start` 默认监听 `3001`，部署时直接指定端口即可：

```bash
PORT=8080 HOST=127.0.0.1 pnpm start
```

打开 <http://localhost:8080>。前端产物由 Fastify 直接托管，同源，无 CORS 问题。

### 环境变量

**后端 / 生产**

| 变量 | 默认值 | 说明 |
|---|---|---|
| `PORT` | `3001` | 后端监听端口；`0` 表示由系统分配空闲端口 |
| `HOST` | `0.0.0.0` | 后端监听地址；放在 nginx 后面时建议 `127.0.0.1` |
| `MAX_ROOMS` | `200` | 最大房间数 |
| `ALLOWED_ORIGINS` | 空 | 逗号分隔的 Socket.IO 允许来源；空表示同源/本地开发 |
| `WEB_DIST` | `src/frontend/dist` | 静态资源目录，支持绝对路径或相对当前工作目录的路径 |

**前端开发 / 冒烟测试**

| 变量 | 默认值 | 说明 |
|---|---|---|
| `FRONTEND_PORT` | `5173` | Vite 开发服务器端口 |
| `FRONTEND_HOST` | 空 | Vite 开发服务器监听地址（空表示 Vite 默认） |
| `BACKEND_URL` | 空 | 开发代理的完整后端地址，优先级最高 |
| `BACKEND_PORT` | `PORT` 或 `3001` | 未设 `BACKEND_URL` 时，用该端口拼出代理地址 |
| `SMOKE_URL` | 空 | 冒烟测试目标地址，未设时按 `BACKEND_URL` / `PORT` 推导 |

前端开发变量也可写在 `src/frontend/.env.local` 中（Vite 自动读取）。

## 目录结构

```text
pelicant-bike/
  product/                    # 产品文档
  scripts/smoke.mjs           # 三客户端端到端冒烟测试
  src/
    shared/src/
      types.ts                # 协议 DTO、角色、地图类型、常量
      events.ts               # Socket.IO 事件与 ACK 类型
    backend/
      maps/mountain-01.json   # 赛道数据
      src/
        index.ts              # Fastify + Socket.IO + 静态资源
        config.ts
        game/
          config.ts           # 物理调参集中地
          maps.ts
          simulation.ts       # Matter.js 权威模拟
        rooms/
          manager.ts          # 房间/会话/重连 token
          room.ts             # 房间状态机、60 Hz tick、快照
          errors.ts
        network/
          handlers.ts         # Socket.IO 事件与参数校验
    frontend/
      src/
        routes/               # Home / Lobby / Game / Result（SvelteKit SSG）
        lib/
          components/         # Hud / Controls / RoleGlyph / SceneBackdrop / ui
          game/GameScene.ts   # Phaser 渲染与快照插值
          motion/actions.ts   # reveal / press 动效 action
          net/socket.ts       # Socket.IO 客户端 + ACK Promise
          state/game.ts       # Svelte store 与所有游戏操作
        styles/global.scss
      static/                 # favicon 等静态资源
      dist/                   # 预渲染产物（Fastify 托管）
```

## 网络与同步

- 服务端固定 60 Hz 推进 Matter.js；每 3 tick（20 Hz）广播 `game:state`。
- 客户端只发操作意图，不模拟权威物理；Phaser 按快照做约 55 ms 的插值。
- 按键按下/松开立即发送，按住时每 100 ms 补发状态，避免服务端 600 ms 失活清理。
- 服务端按角色过滤输入：`pedal` 只接受脚，`lean*` 只接受身体，`jump` 只接受嘴。
- 跳跃只处理按下边沿，必须接地且冷却结束；持续按住不会连跳。
- 每局使用新的 `matchId`，重开时清空旧快照与输入。

### Socket.IO 事件

| 方向 | 事件 | 说明 |
|---|---|---|
| C→S | `room:create` | `{ nickname }` → `SessionInfo` |
| C→S | `room:join` | `{ code, nickname }` |
| C→S | `room:leave` | 离开房间 |
| C→S | `session:resume` | `{ token }` 断线重连 |
| C→S | `player:role` | `{ role }` |
| C→S | `player:ready` | `{ ready }` |
| C→S | `game:start` | 房主开始 |
| C→S | `game:input` | `{ seq, action, pressed }` |
| C→S | `game:rematch` | 结算后回大厅 |
| S→C | `room:update` | 房间公开状态 |
| S→C | `game:countdown` | `{ matchId, startAt }` |
| S→C | `game:state` | `GameSnapshot` |
| S→C | `game:finish` | `FinishResult` |

ACK 统一为 `{ ok: true, data }` 或 `{ ok: false, code, message }`。

## 赛道格式

地图在 `src/backend/maps/*.json`，由后端通过 `/api/maps/:id` 下发给前端，前后端共用同一份数据。

- `terrain` 是若干独立线段；相邻线段之间没有连接就是沟壑。
- `obstacles` 目前只有 `rock` / `bomb`，作为静态刚体处理。
- `checkpoints` 用于翻车后重置；雪崩不会暂停。
- 当前灰盒把“脚”实现为接地时的速度控制器（`accel` / `maxSpeed`），轮子同步角速度做视觉滚动；身体和跳跃仍由 Matter.js 刚体与冲量处理。

物理参数集中在 `src/backend/src/game/config.ts`，可直接改完重启后端试手感。

## 测试

```bash
pnpm typecheck
pnpm build
pnpm smoke   # 需要先启动服务端
```

`pnpm smoke` 会模拟三个客户端完成建房、选角、准备、开始，并自动踩踏/过沟，期望拿到 `win`。

## 已知限制 / 下一步

- **物理手感需要多轮试玩调参**：目前的自动回正、跳跃高度、沟壑宽度都是为了灰盒可通关；脚的速度控制是街机近似，不是真实轮胎摩擦。
- 翻车重置目前是即时回到检查点，还没有 1 秒延迟与镜头反馈。
- 断线时没有暂停雪崩，只是保留 15 秒重连宽限。
- 炸弹仍是静态障碍，没有爆炸击飞。
- 没有美术/音效资源；鹈鹕和自行车是 Phaser Graphics 几何占位。
- 移动端按钮可用，但安全区、横屏提示、长按菜单屏蔽还需要实测。
- 没有账号、数据库、排行榜；房间在内存中，进程重启即清空。
- 类型目前是手写共享包，后续可考虑从单一 schema 生成。

## 部署提示

单进程即可：Fastify 同时提供静态资源、API 和 Socket.IO，适合 systemd 或一台小 VPS。若前置 nginx/Caddy，请确保代理 WebSocket：

```nginx
location /socket.io/ {
    proxy_pass http://127.0.0.1:3001;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
}
```

房间状态在内存中，因此只能单实例运行，不要开多进程 cluster。