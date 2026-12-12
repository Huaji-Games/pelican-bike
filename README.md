# Pelican’t Ride｜不会骑车的鹈鹕

> AI 已经学会了画鹈鹕骑自行车，而三个人类还没学会怎么让它骑起来。

三人实时联机合作物理网页游戏：三名玩家分别控制同一只鹈鹕自行车的**脚、身体和嘴**，在赛道上配合跨越障碍，甩开身后的海啸或恶狼。仓库里另外附带了一个独立的 Telnet 终端跑酷模式。

- 在线体验：<https://pelicant.huaji.world>
- 终端模式：`telnet telnet.pelicant.huaji.world 2333`（部分终端下 `nc` 键位兼容有问题，建议用 `telnet`）
- 相关文档：[产品文档（PRD）](product/README.md) · [实现说明](src/README.md)

## 本地运行

环境要求：**Node.js 22+**、**pnpm 12.8.1**（可用 `corepack enable` 自动匹配），以及 **Go 1.26+**（仅在本地开发或手动构建终端跑酷模式时需要）。

```bash
pnpm install

# 开发模式（两个终端分别启动前后端，前端已配置代理）
pnpm dev:server   # 后端，默认 3001
pnpm dev:web      # 前端，默认 5173

# 生产构建并启动
pnpm build
pnpm start        # 默认 http://localhost:3001，前后端同源
```

- 单人调试联机时，可用 `pnpm bots -- --me feet` 拉起补位 Bot 自动凑齐三人。
- 终端跑酷模式是独立的 Go 单二进制进程：开发时运行 `pnpm dev:tui`，生产构建用 `pnpm build:tui`，然后直接运行 `./src/tui/dist/pelicant-tui`。本地连接 `telnet 127.0.0.1 2333`。没有其他玩家时，赛道里也会随机刷出会翻车、会超车、会从天而降的 bot 鹈鹕；按 `B` 可以随时开关，`TUI_BOTS=0` 可让新连接默认关闭。

## 部署

房间状态全部保存在内存中，没有外接数据库，因此网页服务**必须单进程运行**（PM2 使用 `fork` 模式、实例数为 `1`，不要使用 `cluster`）。

### PM2 + Caddy

服务器上准备好 Node.js 22+、pnpm、Go 1.26+ 和 PM2 后执行：

```bash
pnpm install --frozen-lockfile
pnpm build
pm2 startOrReload ecosystem.config.cjs --update-env
pm2 save
```

[`ecosystem.config.cjs`](ecosystem.config.cjs) 会启动网页服务（默认 `3210`）与终端服务（默认 `2333`）。终端服务是 `pnpm build` 生成的 Go 单二进制 `src/tui/dist/pelicant-tui`，由 PM2 直接拉起；CI 会同时构建 linux/amd64 与 linux/arm64 版本，部署时按服务器 CPU 自动选择，服务器本身无需安装 Go。启动后可通过 `curl http://127.0.0.1:3210/api/health` 检查状态。

对外访问推荐使用 **Caddy** 做反向代理，自动配置 HTTPS 且原生支持 WebSocket：

```caddyfile
game.example.com {
    reverse_proxy 127.0.0.1:3210
}
```

终端模式为纯 TCP 服务，不经过 Caddy，防火墙直接放行 `2333` 端口即可。

### GitHub Actions 自动部署

仓库已包含 [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)，推送到 `main` 分支会自动完成测试、构建、`rsync` 上传并重载 PM2。工作流会安装 Go，在 CI 中同时交叉编译 linux/amd64 与 linux/arm64 的 TUI 二进制，并在部署时按服务器架构自动选用。在仓库 `Settings → Secrets and variables → Actions` 配置以下参数即可：

- **Secrets**：`DEPLOY_HOST`、`DEPLOY_USER`、`SSH_PRIVATE_KEY`（必填）；`SSH_KNOWN_HOSTS`、`SSH_PORT`（可选，默认 `22`）
- **Variables**：`DEPLOY_PATH`（必填，需为本游戏专用的绝对路径，`rsync --delete` 会清理多余文件）；`DEPLOY_PORT`（默认 `3210`）、`DEPLOY_HOST_BIND`（默认 `127.0.0.1`）、`TUI_PORT`（默认 `2333`）、`TUI_HOST_BIND`（默认 `0.0.0.0`）、`TUI_LANG`（`zh` / `en`，默认 `zh`）

### 常用环境变量

后端不自动加载根目录 `.env`，需通过 shell 或 PM2 传入：

- 网页服务：`PORT`（默认 `3001`，PM2 为 `3210`）、`HOST`（默认 `0.0.0.0`，反代后可设为 `127.0.0.1`）、`MAX_ROOMS`（默认 `200`）、`MAX_CONNECTIONS`（默认 `600`）、`WEB_DIST`（默认 `src/frontend/dist`）、`ALLOWED_ORIGINS`（同源部署留空）
- 终端服务：`TUI_PORT`（默认 `2333`）、`TUI_HOST`（默认 `0.0.0.0`）、`TUI_LANG`（`zh` / `en`，默认 `zh`）、`TUI_BOTS`（`1` / `0`，默认 `1`；设 `0` 时新连接默认关闭 bot，游戏中按 `B` 仍可临时开启）

## 常用脚本

```bash
pnpm test       # 运行后端单元测试与 Go TUI 测试
pnpm typecheck  # 后端 + 前端类型检查，以及 Go TUI 的 go vet
pnpm build:tui  # 只构建终端跑酷模式的单二进制
pnpm test:tui   # 只运行 Go TUI 测试
pnpm sweep      # 用脚本跑完 6 条赛道，验证可正常通关（可接赛道名如 woods-02）
pnpm smoke      # 三客户端端到端联机测试（需先 build 并启动服务）
```
