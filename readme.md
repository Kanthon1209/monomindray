# Mindray

Go + Next.js 单仓项目。推送 main 后，GitHub Actions 按改动范围构建并部署。每次向生产发布新改动都要[更新产品版本](docs/operations/deployment.md#版本管理)。升版会触发完整构建。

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
| `task release` | 推送当前 main，触发自动发布。上线结果见 Actions |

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

## 生产发布

提交前同步更新产品版本、锁文件和[变更记录](CHANGELOG.md)。部署验证通过后，为已验证的提交创建带注释的版本标签并推送到 origin。

推送到 `main` 后，查看 [ci-cd](https://github.com/Kanthon1209/monomindray/actions/workflows/ci-cd.yml) 对应提交的构建、发布和部署结果。也可在 Actions 选择 main 手动运行。

[部署手册](docs/operations/deployment.md) 说明服务器要求、SSH 授权、Release 压缩包、迁移和回退流程。自动发布使用服务器已有的运行环境。原有本地同步脚本仅用于应急维护。

### Caddy

- 配置：`deploy/Caddyfile`
- 生产：改 `SITE_ADDRESS`（域名），开放 80/443，自动 HTTPS
- 路由：`/api/*` → `api:8080`（保留 `/api` 前缀，与后端 `/api/v1/...` 一致），其余 → `web:3000`
- ECS 快同步配置还映射 pgAdmin 的 5050 端口，实际可用性取决于服务状态和网络配置。
