# Pelican’t Ride｜不会骑车的鹈鹕

v0.1.15：功能合并版，物理与地图沿用已删除速度致死的v0.1.14，基于用户提供的 new/pelican-bike-main，保留沙滩森林、海啸与狼、地域障碍和部署配置。

v0.1.9玩法：高障碍与四组急降坡，坡道、落地姿态和实际翻车联动。固定三人合作，分别控制脚、身体和嘴。

## 本版内容

- 新增四组约24–36度的连续爬坡、坡顶与急降地形；礁石/倒木最高86。
- 下坡会自然增速，但不再添加任何超速前栽力矩、计时惩罚或速度判死。实际车头触地、倾覆和掉坑仍会翻车。
- 落地交由刚体碰撞处理，不再按冲击速度数值直接翻车；只有实际头部触地、持续倾覆或掉坑才重置。
- 坡前有减速标识，HUD显示坡道提醒和实际翻车原因。

- 18000长度赛道，6处150–180宽断崖和20处地域障碍/陷阱。
- 沙滩礁石、漂流木、预警后冲岸的海浪；森林盘根、倒木和荆棘带。
- 海浪和荆棘有服务端碰撞与减速/失衡效果，起跳可以避开。
- 沙滩与森林各12帧8fps循环动画，保留中点平滑过渡。

- 踩踏采用沿坡面方向的有限加速度速度反馈：按住加速，松开逐渐减速；保留碰撞冲量和惯性，腾空不能直接改变水平速度。此控制仍是街机辅助，不是完整轮胎扭矩模型。
- 首页、大厅、结算使用“改进1”的排版、字体、动画与六格房间码输入。
- 采用“改进1”的鹈鹕和自行车造型，保留倾斜及伸脖戳地动画。
- 队友标签根据真实踩踏、倾斜、戳地状态亮起。
- 嘴在地形支撑处施加车头冲量，起跳同时产生抬头旋转；空中不能二段跳。
- 身体控制的是鹈鹕的重心：A/D 在完全后仰（-1）到完全前倾（+1）之间连续移动，松手后停在原地，平地上不会自己回中。
- 坡度会推着重心走：上坡向后拽、下坡向前拖，玩家可以随时反向修正，但坡度是持续的压力而非锁定。
- 松开踩踏后不再硬刹车：下坡继续滑行加速，上坡会停下并沿坡滑回，平地上两秒左右停稳。
- 重心偏移在坡上会被放大：上坡时仍然后仰容易后翻，下坡时依然前倾容易前滚翻；同样的姿态在平地上完全安全。
- 起跳方向随重心变化：前倾起跳同时向前，后仰起跳向后；同时姿态会换取跳跃高度——直立跳得高、前倾跳得远。
- 因此高墙（tall）必须直立跳过，尖刺带（spikes）必须前倾远跳过去。
- 炸弹（bomb）扫到不会死，但会把鹈鹕炸飞一段距离；炸飞期间不可操作，落地后继续骑。
- 空中姿态只做微调（有角速度上限），长时间死按同一方向也不会把车转翻。
- 死亡不等于失败：翻车/踩刺/掉坑只会回到检查点，被海啸或狼追上才输。死亡瞬间镜头定格 1 秒并标出死因。
- 六条赛道从易到难（前三条海滩、后三条森林），通关后有“下一关”，六关全胜即“全部通关”。
- 起跳效率随姿态变化；HUD显示接地、腾空、车架角度、重心位置与跳跃原因。
- 六处断崖随路线加宽，障碍间保留落地和再次起跳的窗口。

- 使用提供版本的 SvelteKit 3 / Svelte 5、routes 与 lib 目录，以及 pnpm 工作区。
- 移除 React、React Router、TSX 入口及 npm 锁文件。
- 保留沙滩至森林平滑过渡、8帧卡通海啸与凶狼动画、近距离红色呼吸警示。
- 保留跳跃边沿校验、重开输入清理、断线重连与结算恢复。

## 运行

需要 Node.js 22+、pnpm 12.8.1。

安装：pnpm install
测试：pnpm test
检查：pnpm typecheck
构建：pnpm build
启动：pnpm start

打开 http://localhost:3001 。开发时分别执行 pnpm dev:server 和 pnpm dev:web，网页地址为 http://localhost:5173 。

## 目录

- src/frontend/src/routes：SvelteKit 首页、大厅、游戏、结算入口。
- src/frontend/src/lib/components：Svelte HUD、操作按钮与危险提示。
- src/frontend/src/lib/game：Phaser 场景、背景与追赶动画。
- src/frontend/src/lib/state/game.ts：Svelte store、房间和重连逻辑。
- src/frontend/static/assets：PNG 帧表与 GIF 动画预览。
- src/backend/src：权威物理、房间、Socket.IO及静态页面路由。
- src/shared/src：共享类型与协议。
- tests：操作、重连、环境切换与追赶回归测试。
- product/Pelicant-Ride.md：原始玩法大纲，包含尚未实现的设计目标。

Phaser仅在客户端动态加载，Socket.IO按需创建；静态预渲染不会启动物理或连接服务器。生产生成 index.html、lobby.html、game.html、result.html，由Fastify同源托管。

## 操作

一人建房，另外两人用六位房间码加入。选角色并全部准备后，房主开始。脚按住空格踩踏，身体A/D调整姿态，嘴按空格戳地跳跃。手机直接用屏幕按钮。

## 调试用角色 Bot

不用每次开三个页面。Bot 只连接后端，所以开发模式下需要 **三个终端**：

```bash
# 终端 1：后端 3001
pnpm dev:server

# 终端 2：前端 5173
pnpm dev:web

# 终端 3：你要调试“脚”，bot 自动补身体和嘴，并创建一个房间
pnpm bots -- --me feet
```

命令会打印房间码和链接；**打开 dev 那个 5173 链接**，加入、选择对应角色并准备。如果房间由 bot 创建，bot 房主会在三人全部准备后自动开始。

如果不想开 Vite，也可以走生产模式：

```bash
pnpm build
pnpm start          # 页面在 http://localhost:3001
pnpm bots -- --me feet
```

此时打开 bot 输出的 **prod 链接**（3001），不要开 5173。

也可以加入你自己创建的房间：

```bash
pnpm bots -- --me feet --room 123456
```

其他用法：

- `pnpm bots -- --roles feet,body,beak`：三个角色全由 bot 控制，适合观察或压测。
- `pnpm bots -- --no-start`：即使 bot 是房主也不自动开始。
- `pnpm bots -- --help`：查看全部参数。

Bot 复用 `scripts/course-driver.mjs` 里的简单驾驶逻辑：脚按坡度决定踩踏、身体做基础平衡、嘴在沟壑/障碍前起跳。它不追求智能，只保证能补位、能跑完一局。

## 验证

66项回归测试覆盖碰撞惯性、平衡救车、危险姿态翻车、减速解除风险、落地冲击、完整赛道、跳跃和重连。正确配合减速与跳跃可通关；高水平持续平衡也允许救回高速对局，不再仅因超速时长强制判败。

本轮优先实现设计文档中的核心物理联动；当前关卡延长至18000，尚未扩展到文档建议的2–4分钟，也未增加音效或炸弹特殊击飞。

房间使用内存存储，需要单进程运行；没有账号、数据库、排行榜和音效。环境变量：PORT默认3001，HOST默认0.0.0.0，MAX_ROOMS默认200；WEB_DIST和ALLOWED_ORIGINS按需设置。

## 自动部署

已合入GitHub Actions与PM2单实例配置，详见[部署说明](部署说明.txt)。本地默认3001；部署工作流默认3210、绑定127.0.0.1。上传至服务器前会运行测试、类型检查和构建。请先配置GitHub Secrets和专用DEPLOY_PATH；本次未实际执行远程部署。

## 技术栈与后端选型

前端使用 SvelteKit 3（adapter-static SSG）、Svelte 5、Vite、TypeScript、SCSS 和 Phaser 3；网络使用 Socket.IO v4；后端使用 Node.js 22+、Fastify 和 Matter.js；共享类型位于 pnpm 工作区的 `src/shared`。房间与会话保存在内存中。

产品文档最初采用 Express，当前实现采用 Fastify，选型理由是 TypeScript 支持、内建日志和插件机制。保留 Matter.js 与 Socket.IO，以复用权威物理方案，让三名玩家操作同一个服务端状态。原项目曾评估 Go 与自研物理，但物理重写、调参成本较高，未采用。

## 环境变量详表

### 后端与生产运行

| 变量 | 默认值 | 作用 |
|---|---|---|
| `PORT` | `3001` | 后端监听端口，整数 0–65535；0 表示系统分配空闲端口。 |
| `HOST` | `0.0.0.0` | 后端监听地址，反向代理后可用 `127.0.0.1`。 |
| `MAX_ROOMS` | `200` | 最大房间数，必须为不小于 1 的整数。 |
| `ALLOWED_ORIGINS` | 空 | 逗号分隔的 Socket.IO CORS 来源列表；空时不传入自定义 CORS 配置，通常使用同源部署。此项不能替代身份认证。 |
| `WEB_DIST` | `src/frontend/dist` | 静态产物目录；默认路径相对后端模块定位，自定义相对路径按当前工作目录解析，也支持绝对路径。 |

### 前端开发与冒烟测试

| 变量 | 默认值 | 作用 |
|---|---|---|
| `FRONTEND_PORT` | `5173` | Vite 开发服务器端口。 |
| `FRONTEND_HOST` | 未设置 | 使用 Vite 默认监听地址；需要其他设备访问时可显式设置。 |
| `BACKEND_URL` | 未设置 | 开发代理完整后端地址，优先于端口拼接。 |
| `BACKEND_PORT` | `PORT` 或 `3001` | 未设置 `BACKEND_URL` 时，代理连接 `http://127.0.0.1:<端口>`。 |
| `SMOKE_URL` | `http://127.0.0.1:3001` | `scripts/smoke.mjs` 的测试地址；不会自动跟随 `PORT` 或 `BACKEND_URL`，使用其他端口时必须显式设置。 |

前端开发变量可写入 `src/frontend/.env.local`，由 Vite 读取；后端环境变量需传给启动进程，后端不自动加载该文件。

以上为应用的 10 个配置变量。PM2 配置默认端口为 `3210`；GitHub Actions 部署还需要 Secrets，详见 [部署说明](部署说明.txt)，不要将 Secrets 写入仓库。

## 网络与同步

- 服务端按固定 `1/60` 秒步长推进 Matter.js，即目标 60 Hz；每 3 个物理 tick 广播一次快照，目标 20 Hz。计时器负责唤醒，实际物理步长由累积时间控制。
- 客户端发送操作意图，权威位置、碰撞、跳跃和翻车由服务端决定。Phaser 在前后两帧快照间按约 55 ms 插值，减少画面跳动；插值不等于客户端预测。
- 按键按下和松开立即发送；按住时每 100 ms 补发输入。服务端在输入失活 600 ms 后清理状态。
- 服务端按角色校验：脚控制 `pedal`，身体控制 `leanLeft` / `leanRight`，嘴控制 `jump`。
- 跳跃仅接受新的按下边沿，还需满足支撑、接地与冷却条件；持续按住、重发数据包或腾空不能触发连续跳跃。
- 每局采用新的 `matchId`；重开时清空输入与旧快照。断线后清理玩家输入，重连时恢复当前房间，并补发对应倒计时、游戏快照或结算。
- 断线保留 15 秒重连宽限；比赛与追赶者继续运行。

### Socket.IO 事件与参数

类型以 `src/shared/src/events.ts` 和 `types.ts` 为准。13 个核心游戏事件之外，还声明了一个服务端 `error` 事件，共 14 个类型声明。

| 方向 | 事件 | 参数与返回 |
|---|---|---|
| 客户端 → 服务端 | `room:create` | `{ nickname: string }`，ACK 返回 `SessionInfo`。 |
| 客户端 → 服务端 | `room:join` | `{ code: string, nickname: string }`，ACK 返回 `SessionInfo`。 |
| 客户端 → 服务端 | `room:leave` | 无业务参数，ACK 返回 `{ ok: true }`。 |
| 客户端 → 服务端 | `session:resume` | `{ token: string }`，ACK 返回 `SessionInfo`。 |
| 客户端 → 服务端 | `player:role` | `{ role: 'feet' \| 'body' \| 'beak' }`，ACK 返回 `null`。 |
| 客户端 → 服务端 | `player:ready` | `{ ready: boolean }`，ACK 返回 `null`。 |
| 客户端 → 服务端 | `game:start` | 无业务参数，ACK 返回 `null`，由房主发起。 |
| 客户端 → 服务端 | `game:input` | `{ seq: number, action: 'pedal' \| 'leanLeft' \| 'leanRight' \| 'jump', pressed: boolean }`；无 ACK。 |
| 客户端 → 服务端 | `game:rematch` | 无业务参数，ACK 返回 `null`，结算后回到大厅。 |
| 服务端 → 客户端 | `room:update` | `RoomView`：`code`、`phase`、`hostId`、`players`。 |
| 服务端 → 客户端 | `game:countdown` | `{ matchId: string, startAt: number }`。 |
| 服务端 → 客户端 | `game:state` | `GameSnapshot`：局号、tick、服务端时间、车体、队友活动、追赶位置、进度、翻车数、耗时与阶段。 |
| 服务端 → 客户端 | `game:finish` | `FinishResult`：`matchId`、`result`（`win` / `lose` / `abort`）、原因、耗时、进度与翻车数。 |
| 服务端 → 客户端 | `error` | `ErrorMessage`：`{ code: string, message: string }`，额外错误通道类型。 |

ACK 为 `{ ok: true, data: T }` 或 `{ ok: false, code: string, message: string }`，作为事件最后一个参数的回调传入。`SessionInfo` 包含 `room`、重连用 `token`、`playerId`。

`GameSnapshot.bike` 还包含接地、起跳效率、速度、跳跃状态/冷却/次数、坡度、下坡风险、翻车原因与陷阱受击状态，不能用原版精简快照类型替换。完整嵌套字段请参见共享类型文件。

## 赛道格式

地图位于 `src/backend/maps/*.json`，通过 `/api/maps/:id` 提供给前端；前后端使用同一份数据。

- `terrain` 由 `from` / `to` 线段组成，线段之间的空隙是断崖。
- `obstacles` 支持 `rock`、`bomb`、`reef`、`driftwood`、`tide`、`root`、`log`、`thorns`，包含位置与宽高；周期陷阱还可配置 `cycleMs`、`activeMs`、`warningMs`、`offsetMs`。
- `checkpoints` 用于翻车重置，追赶者不会因重置而回退或暂停。
- 当前赛道长 18000，包含 6 处断崖、20 处地域障碍/陷阱和 4 组急降坡。踩踏是接地时的速度控制，跳跃与空中旋转通过刚体冲量和姿态控制联动。

物理参数集中在 `src/backend/src/game/config.ts`；修改后需重启后端。

## 已知限制与后续工作

1. 物理手感仍需多人试玩调参；接地踩踏采用街机式速度控制，并非完整轮胎摩擦模拟。
2. 翻车后即时回到检查点，已有风险与原因提示，尚未实现设计文档中的 1 秒重置延迟和完整镜头反馈。
3. 断线不会暂停比赛和追赶者，仅提供 15 秒重连宽限。
4. 炸弹没有爆炸击飞机制，仍按静态障碍处理。
5. 已有角色绘制、背景循环和追赶者动画；尚无音效，不能再把当前版本描述为完全没有美术资源。
6. 手机触控按钮已实现，安全区、横屏适配和长按行为仍需更多真机验证。
7. 没有账号、数据库与排行榜；房间保存在内存，进程重启会清空，只能单实例运行。
8. 协议类型仍由共享包手写维护，尚未采用单一 schema 生成和跨版本协议协商。

关卡时长尚未达到设计文档建议的 2–4 分钟。`product/Pelicant-Ride.md` 包含设计目标，不能将其中全部内容视为已实现功能。

## nginx 与 WebSocket 转发

Fastify 单进程提供静态页面、API 与 Socket.IO。以下配置放入 nginx 的 `server` 块；示例端口为直接运行默认的 `3001`，如果使用默认 PM2 配置，请将两处端口改为 `3210`。HTTPS 证书与域名配置按实际部署补充。

```nginx
location / {
    proxy_pass http://127.0.0.1:3001;
    proxy_set_header Host $host;
}

location /socket.io/ {
    proxy_pass http://127.0.0.1:3001;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
}
```

不要用 PM2 cluster 或多实例直接共享同一组内存房间。自动部署、健康检查和 Secrets 配置详见 [部署说明](部署说明.txt)。
## 历史 v0.1.12 物理联动（速度惩罚已由 v0.1.14 删除）

新增调参项位于 src/backend/src/game/config.ts：driveResponseAccel=720（沿坡面速度修正的加速度上限）、groundLeanAccel=18（接地姿态控制）、descentPitchAccel=8（高速前栽力矩系数）。原有跳跃、空中控制与追赶参数保持不变。

落地保留法向冲击大于700，或法向冲击大于330且坡面相对角度大于0.48弧度的翻车判定；移除仅因较高水平速度叠加中等冲击而翻车的分支。没有增加独立鹈鹕刚体或完整悬挂。

## 历史 v0.1.13 冲坡调整（下列超速参数已由 v0.1.14 删除）

- 额外前栽触发速度由320提高到360（内部坐标单位/秒）。
- 最大额外前栽角加速度由28降低到8；参数descentPitchAccel由14降到8，超速倍率上限由2降到1，超速速度差归一化范围由140扩大到180。
- descentBuildMs=1400：失衡增强时间由0.9秒延长到1.4秒。
- descentWarningMs=450：危险警示从累计超速160毫秒延至450毫秒；坡道预提醒保留。
- 57项测试通过，包括普通速度下坡不判危险、短暂高速下坡留出反应窗口、减速救车、错误前倾仍翻车及完整赛道。
- 跳跃、地图、障碍、基础车速、落地碰撞和追赶者设置不变。

## v0.1.14：速度本身不再致死

- 删除按超速时长判翻车的旧机制和按速度额外增加车头前栽的机制。
- 删除按落地冲击速度数值直接重置的分支，碰撞本身仍由 Matter.js 计算。
- 删除超速危险提示和对应死亡原因类型；坡道只保留地形提醒。
- 删除 descentSafeSpeed、descentPitchAccel、descentBuildMs、descentWarningMs 参数；保留 driveResponseAccel=720 和 groundLeanAccel=18。
- 翻车原因仅保留 head_impact（实际头部触地）、overturn（持续倾覆）、fall（掉坑）；追赶者追上仍会失败。
- 真实翻车仍回到检查点，追赶者不会后退；检查点若已被追赶者越过，重置后仍可能失败。这一流程没有改动，速度本身不再触发它。
- 60项测试包括高速不强制重置、无额外前栽惩罚、真实头部触地、跳跃、重连与完整赛道通关。


## v0.1.15 合并功能

- 键盘输入保留 event.code，增加 event.key 备用识别及捕获阶段监听。游戏结束后停止拦截按键，结算按钮支持空格确认。
- 胜负结算在游戏画面上弹窗，不再自动跳往独立结算页；保留再来一局和返回首页。
- 趣味总结使用服务端实际 jumpCount、最高速度、翻车数和最近追赶距离；不会因嘴部短脉冲未被采样而误称零跳跃。
- 首页增加“外观”入口（/appearance）。鹈鹕与自行车各6种配色，可滚动选择、点击预览并在本机保存。此版本只合入原版的预览选择页，尚未将配色应用到Phaser游戏角色，也不向其他玩家同步。
- 新增独立单人终端跑酷 src/tui，通过telnet连接；它与网页三人游戏是两个独立模式。
- GitHub Actions与PM2同时支持网页进程 pelicant 和终端进程 pelicant-tui；本次未上传或执行远程部署。
- 未合入此前尚未完成的“下坡接坑洞”实验地图。服务端物理、地图和GameScene与v0.1.14逐字节一致，未恢复超速判死。

### 终端模式运行

先执行 pnpm install 和 pnpm build。网页生产运行仍为 pnpm start，终端生产运行使用：

```bash
pnpm --filter @pelicant/tui start
```

开发运行：pnpm dev:tui。客户端连接示例：telnet 127.0.0.1 2333。
终端画面固定 80x24，支持 ANSI 真色。空格/W/方向上键开始或跳跃，D/方向右键加速（消耗体力），S/方向下键空中俯冲，C 切换颜色，R 重开，Q 退出。每个连接独立游戏，最高分仅在终端进程内共享。

玩法是无限流：地形持续向前生成，潮水从左侧追赶；俯冲可提速并甩开潮水，吃鱼群维持连击，每约 780 个世界单位触发一次遗物三选一。五种生态（COAST / MANGROVE / CANYON / FROSTLINE / NIGHTFALL）会随距离循环切换，各自的天空、地面与障碍权重不同。10 种遗物可以叠加，包括额外跳跃、加速、护盾、鱼群磁力、跳高、缓降、连击增益、退潮、体力折扣与分数加成。

| 变量 | 默认值 | 用途 |
|---|---|---|
| TUI_PORT | 2333 | 终端TCP监听端口，整数1–65535；部署工作流也支持同名仓库Variable。 |
| TUI_HOST | 0.0.0.0 | 终端监听地址；本地试玩使用127.0.0.1。 |

部署时终端使用独立TCP端口，不能使用HTTP location块代理；需要代理时使用TCP转发配置。网页仍为单实例权威物理，PM2中的第二个进程只服务独立终端玩法。

### 合并验证

66项测试通过；后端、前端、终端类型检查与生产构建通过。真实浏览器三人联机47.5秒、100%进度、0翻车通关，游戏内结算弹窗和空格重开正常；外观选择刷新后保留，终端TCP连接和退出测试通过。
