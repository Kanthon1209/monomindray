# Mindray

Go + Next.js 单仓项目。日常发布在本机构建并直接同步 ECS。GitHub Actions 仅支持手动触发。

[文档索引](docs/README.md) · [协作规范](CONTRIBUTING.md) · [AI 约定](AGENTS.md) · [任务看板](docs/planning/BOARD.md) · [变更记录](CHANGELOG.md)

AI 接手时先读根目录 AGENTS.md，再按任务查[业务入口](docs/architecture/modules.md)。新克隆的仓库按[协作规范](CONTRIBUTING.md)启用提交检查。

## 统一命令

在仓库根目录使用 Go Task v3。可用 Go 安装，确保 Go 的 bin 目录在 PATH 中。

```sh
go install github.com/go-task/task/v3/cmd/task@v3.45.4
task --list
```

| 命令 | 用途 |
|---|---|
| `task where -- 问卷审批` | 只列匹配的业务入口。省略关键词可列出业务名称 |
| `task modules:check` | 检查改动文件的模块边界和大小 |
| `task setup` | 下载 Go 依赖并按锁文件重装前端依赖 |
| `task dev` | 使用 deploy/.env 启动本地 Compose 全栈 |
| `task dev:api` / `task dev:web` | 单独启动本机服务 |
| `task test` / `task lint` | Go 测试 / Go vet 和 ESLint |
| `task api:generate` / `task api:check` | [生成 API 契约与前端类型](contracts/README.md) / 检查差异和类型 |
| `task api:list -- hospitals` / `task api:show -- GetHospital` | 按模块列出接口 / 查看单个操作及引用类型 |
| `task check` / `task build` | 测试与静态检查 / 本地编译与前端构建 |
| `task deploy` / `task deploy:api` / `task deploy:web` | 实际更新 ECS，默认执行数据库迁移 |
| `task release` | 构建、推送 main、迁移、部署 API 和 Web、核验线上版本与访问状态 |

部署前可用 `task --dry deploy` 核对命令。详细行为见[部署手册](docs/operations/deployment.md)。

## 目录

```text
apps/backend     Go (go-zero) API
apps/frontend    Next.js Web
deploy/          生产 / 本地 compose、Caddy、环境变量模板
scripts/         本机 → ECS 快同步（不经 git）
.github/workflows  CI 与部署
specs/           需求与设计笔记
```

## 旧仓库与 Git 历史

| 原仓库 | 处理 |
|--------|------|
| `Kanthon1209/mindray-frontend` | **历史已保留**：本仓由该仓迁入，`apps/frontend/**` 可用 `git log --follow` 查看 |
| `Kanthon1209/mindray-backend` | 本地从未产生有效提交（`origin/main` 已失效），代码作为新文件并入 `apps/backend` |
| 远端旧仓 | 建议在 GitHub 上 **Archive**，README 指向本 monorepo；不要再向旧仓推送 |

本仓 remote：

- `origin` → `git@github.com:Kanthon1209/monomindray.git`
- `legacy-frontend` / `legacy-backend` → 旧仓（只读备份，勿再 push）

## 本地开发

```bash
# 1. 准备环境变量
cp deploy/.env.example deploy/.env

# 2. 整栈（含 Caddy :80）
docker compose -f deploy/docker-compose.dev.yml --env-file deploy/.env up --build

# 或：只起数据库，本机跑前后端
docker compose -f deploy/docker-compose.dev.yml --env-file deploy/.env up postgres
cd apps/backend && go run .
cd apps/frontend && npm ci && npm run dev
```

- API: `http://localhost:8080`
- Web: `http://localhost:3000`
- 经 Caddy: `http://localhost/api/...`、`http://localhost/`

## 开发快同步到 ECS

按约定先在本地提交，再执行脚本。脚本直接打包工作区，不执行 Git 操作。运行前检查工作区是否混入无关改动。

```powershell
# Windows（推荐）
.\scripts\deploy-ecs.ps1              # 构建 + goose up + 重启
.\scripts\deploy-ecs.ps1 -Target web  # 只更前端（仍会 goose up）
.\scripts\deploy-ecs.ps1 -Target api
.\scripts\deploy-ecs.ps1 -SkipBuild
.\scripts\deploy-ecs.ps1 -SkipMigrate # 跳过数据库迁移
```

```bash
# Git Bash / WSL / macOS
./scripts/deploy-ecs.sh
SKIP_MIGRATE=1 ./scripts/deploy-ecs.sh
```

前提：本机已配置 SSH Host `mindray`（或设 `MINDRAY_SSH_HOST`），ECS 目录默认 `/home/kanthon/mindray`。  
流程：本机构建 → scp → 起 postgres → **`scripts/goose-up.sh`（与 Actions 相同）** → 重启 api/web。

数据库迁移使用 [pressly/goose](https://github.com/pressly/goose)：对比 `apps/backend/migrations` 与库内版本表，只执行未应用的 SQL。手动检查：

```bash
# 在 ECS 上
./scripts/goose-up.sh status
./scripts/goose-up.sh up
```

日常同步不会更新远程 Git。只有明确要求时才 push，push 不会自动触发部署。

## 生产（ECS）

服务器要求：**正式流水线禁止**在 ECS 上跑 `npm ci` / `go build`。开发快同步用 `docker-compose.ecs.yml` 时，`--build` 仅基于本机已编译产物做轻量镜像层。

```text
/home/kanthon/mindray/          # 本仓 clone
└── deploy/.env                 # 仅服务器保存密钥
```

首次：

```bash
git clone <monorepo-url> /home/kanthon/mindray
cd /home/kanthon/mindray/deploy
cp .env.example .env   # 填真实密钥与 SITE_ADDRESS
# 先由 CI 推好镜像，或临时手动 docker pull
IMAGE_TAG=<sha> docker compose up -d
```

手动从 main 运行 GitHub Actions `ci-cd.yml` 时：

```text
backend/frontend 检查通过 → 构建并推送 GHCR 镜像
  → SSH → git fetch + git reset --hard origin/main → compose up postgres → goose up → compose up -d
```

当前仅启用 workflow_dispatch。PR 和 push 均不会触发。手动运行会发布镜像，只有 main 分支执行 ECS 部署。该流程会覆盖服务器工作树，可能替换尚未 push 的本地发布。
### GitHub Secrets

| Secret | 含义 |
|--------|------|
| `SSH_HOST` | ECS 主机 |
| `SSH_USER` | SSH 用户 |
| `SSH_PRIVATE_KEY` | 部署私钥 |
| `GHCR_USER` / `GHCR_PULL_TOKEN` | 若镜像私有，ECS 拉包用（公开包可省略 login） |

### Caddy

- 配置：`deploy/Caddyfile`
- 生产：改 `SITE_ADDRESS`（域名），开放 80/443，自动 HTTPS
- 路由：`/api/*` → `api:8080`（保留 `/api` 前缀，与后端 `/api/v1/...` 一致），其余 → `web:3000`
- ECS 快同步配置还映射 pgAdmin 的 5050 端口，实际可用性取决于服务状态和网络配置。

## 镜像

```text
ghcr.io/kanthon1209/mindray-api:<git-sha>
ghcr.io/kanthon1209/mindray-web:<git-sha>
```
