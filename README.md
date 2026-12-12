# Pelican’t Ride｜不会骑车的鹈鹕

> AI 已经学会了画鹈鹕骑自行车，而三个人类还没学会怎么让它骑起来。

三人实时联机合作物理网页游戏：三个人分别控制同一只鹈鹕自行车的**脚、身体、嘴**，在 6 条海滩/森林赛道上逃离身后的海啸和恶狼。仓库里还带了一个独立的 **Telnet 终端跑酷模式**。

- 产品文档：[`product/README.md`](product/README.md)
- 实现说明：[`src/README.md`](src/README.md)

## 怎么玩

一个人建房拿 6 位房间码（或直接甩邀请链接给朋友），凑齐三人分别选**脚 / 身体 / 嘴**即可开局：

- **脚**：按住 `Space` 踩踏加速，松开滑行
- **身体**：`A` 后仰 / `D` 前倾，控平衡，也决定起跳方向（直立跳得高，前倾跳得远）
- **嘴**：点按 `Space` 用嘴戳地起跳
- **手机端**：横屏直接用屏幕按钮

翻车、踩刺、掉坑不会直接输，会退回安全助跑台重来；被海啸或恶狼追上才算输。

## 本地跑起来

需要 **Node.js 22+** 和 **pnpm 12.8.1**（`corepack enable` 可以自动切版本）。

```bash
pnpm install

# 开发模式（开两个终端）
pnpm dev:server   # 后端，默认 3001
pnpm dev:web      # 前端，默认 5173，已代理 /api 和 /socket.io
```

一个人调试懒得开三个窗口，可以再开一个终端拉起补位 Bot：

```bash
# 比如你玩脚，Bot 自动补身体和嘴并建房，直接打开终端打印的链接就行
pnpm bots -- --me feet
```

想直接跑构建后的版本：

```bash
pnpm build
pnpm start        # http://localhost:3001，前后端同源
```

终端跑酷模式是单独进程，需要另外启动：

```bash
pnpm dev:tui                      # 开发
pnpm --filter @pelicant/tui start # 生产（需先 build）
telnet 127.0.0.1 2333             # 连上去玩
```

## 部署到服务器

房间全在内存里，没有数据库，所以网页端**只能单进程跑**（PM2 保持 `fork`、1 个实例就行，别开 `cluster`）。

### 手动部署（PM2 + Caddy）

服务器上装好 Node.js 22+、pnpm、PM2，拉下代码直接跑：

```bash
pnpm install --frozen-lockfile
pnpm build
pm2 startOrReload ecosystem.config.cjs --update-env
pm2 save
```

[`ecosystem.config.cjs`](ecosystem.config.cjs) 会同时拉起网页（默认 `3210`）和终端版（默认 `2333`）两个单实例进程。跑完可以 `curl http://127.0.0.1:3210/api/health` 看一眼是否正常。

对外访问**推荐使用 Caddy** 反代，自带自动 HTTPS，WebSocket / Socket.IO 也不用写多余配置：

```caddyfile
game.example.com {
    reverse_proxy 127.0.0.1:3210
}
```

终端版是纯 TCP 服务，不走 Caddy，防火墙直接放行 `2333` 端口即可。

### GitHub Actions 自动部署

仓库里已经配了 [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)，推到 `main` 就会自动跑测试、构建、rsync 上传并重载 PM2。在仓库 `Settings → Secrets and variables → Actions` 填好这几项就行：

- **Secrets**：`DEPLOY_HOST`、`DEPLOY_USER`、`SSH_PRIVATE_KEY`（必填）；`SSH_KNOWN_HOSTS`、`SSH_PORT`（可选，默认 22）
- **Variables**：`DEPLOY_PATH`（必填，填这个项目专用的绝对路径，比如 `/var/www/pelican-bike`，rsync 会删掉目录里多余的文件）；`DEPLOY_PORT`（默认 `3210`）、`DEPLOY_HOST_BIND`（默认 `127.0.0.1`，健康检查连的是 `127.0.0.1`，留默认或 `0.0.0.0`）、`TUI_PORT`（默认 `2333`）

### 常用环境变量

后端不自动读 `.env`，按需在启动命令或 PM2 里传：

- 网页：`PORT`（默认 `3001`，PM2 里是 `3210`）、`HOST`（默认 `0.0.0.0`，挂在 Caddy 后面建议 `127.0.0.1`）、`MAX_ROOMS`（默认 `200`）、`WEB_DIST`（默认 `src/frontend/dist`）、`ALLOWED_ORIGINS`（同源部署留空）
- 终端：`TUI_PORT`（默认 `2333`）、`TUI_HOST`（默认 `0.0.0.0`）、`TUI_LANG`（`zh` / `en`，默认 `zh`）

## 常用脚本

```bash
pnpm test       # 回归测试
pnpm typecheck  # 后端 + 前端 + TUI 类型检查
pnpm sweep      # 脚本跑完 6 条赛道，验证都能过（可指定赛道如 pnpm sweep woods-02）
pnpm smoke      # 三客户端联机端到端测试（需先 build 并启动服务）
```
