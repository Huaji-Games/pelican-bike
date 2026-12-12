# Pelican’t Ride｜不会骑车的鹈鹕

> AI 已经学会了画鹈鹕骑自行车，而三个人类还没学会怎么让它骑起来。

三人实时联机合作物理网页游戏：三名玩家分别控制同一只鹈鹕自行车的**脚、身体和嘴**，在海滩和森林赛道上配合跨越障碍，甩开身后的海啸或恶狼。仓库里另外附带了一个用 Go 写的独立 Telnet 终端跑酷模式。

- 在线体验：<https://pelicant.huaji.world>
- 终端跑酷：`telnet telnet.pelicant.huaji.world 2333`（`nc` 在部分终端下键位兼容有问题，建议用 `telnet`）
- 相关文档：[产品文档（PRD）](product/README.md) / [实现说明](src/README.md)

| 网页版（三人合作） | 终端跑酷模式（Telnet） |
| :---: | :---: |
| ![Pelican't Ride 网页版首页](assets/webui.webp) | ![Pelican't Ride Telnet 终端跑酷界面](assets/tui.webp) |

## 本地运行

需要 **Node.js 22+** 和 **pnpm 12.8.1**（`corepack enable` 可自动匹配）；如果要在本地运行或编译终端跑酷模式，还需 **Go 1.26+**。

```bash
pnpm install

# 开发模式（开两个终端分别启动前后端，前端已配置代理）
pnpm dev:server   # 后端，默认 3001
pnpm dev:web      # 前端，默认 5173

# 生产构建并启动
pnpm build
pnpm start        # 默认 http://localhost:3001，前后端同源
```

- 单人调试联机时，可用 `pnpm bots -- --me feet` 拉起补位 Bot 自动凑齐三人。
- 终端模式是独立进程：开发时跑 `pnpm dev:tui`，生产先 `pnpm build:tui` 再运行 `./src/tui/dist/pelicant-tui`，本地连 `telnet 127.0.0.1 2333`。没有其他真人时赛道里也会随机刷出本地 bot 鹈鹕（按 `B` 随时开关）。

## 部署

网页版的房间与物理状态全在内存里，没有外接数据库，因此**必须单进程运行**（PM2 保持 `fork` 模式、1 个实例，不要开 `cluster`）。

### PM2 + Caddy

服务器上装好 Node.js 22+、pnpm、PM2（以及手动构建所需的 Go 1.26+）后执行：

```bash
pnpm install --frozen-lockfile
pnpm build
pm2 startOrReload ecosystem.config.cjs --update-env
pm2 save
```

[`ecosystem.config.cjs`](ecosystem.config.cjs) 会拉起网页服务（默认 `3210`）和 Go 终端服务（默认 `2333`）。启动后可通过 `curl http://127.0.0.1:3210/api/health` 确认服务正常。

对外提供域名访问推荐使用 **Caddy**，自动签发 HTTPS 证书并原生支持 WebSocket：

```caddyfile
game.example.com {
    reverse_proxy 127.0.0.1:3210
}
```

终端模式走纯 TCP，不经过 Caddy，防火墙放行 `2333` 端口即可。

### GitHub Actions 自动部署

[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) 会在推送到 `main` 时自动测试、构建、`rsync` 上传并重载 PM2。工作流会在 CI 里交叉编译 `linux/amd64` 与 `linux/arm64` 的 Go 终端二进制并按服务器架构自动选用，因此目标服务器无需安装 Go。

在仓库 `Settings → Secrets and variables → Actions` 配置以下参数即可：

- **Secrets**：`DEPLOY_HOST`、`DEPLOY_USER`、`SSH_PRIVATE_KEY`（必填）；`SSH_KNOWN_HOSTS`、`SSH_PORT`（可选，默认 `22`）
- **Variables**：`DEPLOY_PATH`（必填，专用绝对目录，`rsync --delete` 会清理多余文件）；`DEPLOY_PORT`（默认 `3210`）、`DEPLOY_HOST_BIND`（默认 `127.0.0.1`）、`TUI_PORT`（默认 `2333`）、`TUI_HOST_BIND`（默认 `0.0.0.0`）、`TUI_LANG`（`zh` / `en`，默认 `zh`）

### 环境变量

后端不自动读取根目录 `.env`，通过启动命令或 PM2 传入：

- 网页服务：`PORT`（默认 `3001`，PM2 为 `3210`）、`HOST`（默认 `0.0.0.0`，反代后可设 `127.0.0.1`）、`MAX_ROOMS`（默认 `200`）、`MAX_CONNECTIONS`（默认 `600`）、`WEB_DIST`（默认 `src/frontend/dist`）、`ALLOWED_ORIGINS`（同源部署留空）
- 终端服务：`TUI_PORT`（默认 `2333`）、`TUI_HOST`（默认 `0.0.0.0`）、`TUI_LANG`（`zh` / `en`，默认 `zh`）、`TUI_BOTS`（`1` / `0`，默认 `1`；设为 `0` 时新连接默认关闭 bot）

## 常用脚本

```bash
pnpm test       # 运行后端单元测试与 Go TUI 测试
pnpm typecheck  # 后端 + 前端类型检查，以及 Go TUI 的 go vet
pnpm build:tui  # 单独构建终端跑酷模式的二进制文件
pnpm test:tui   # 单独运行 Go TUI 测试
pnpm sweep      # 用脚本跑完 6 条赛道，验证均可通关（可指定赛道如 woods-02）
pnpm smoke      # 三客户端端到端联机测试（需先 build 并启动服务）
```
