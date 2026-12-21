# ECS 发布手册

## 问卷只读查看

`/super` 需要已审核管理员登录和独立查看密码。API 启动时从配置文件同目录读取 `survey-preview.bcrypt`，缺失或格式错误时拒绝查看。只在服务器私有配置中保存 bcrypt 散列，限制权限为 0600，使用安全输入生成，禁止将明文写入命令行、日志或仓库。更换后重启 API，旧授权随进程退出失效。每位管理员限一个有效查看会话，最长 20 分钟。访问记录保留管理员及采集员编号。

## 版本管理

每次生产发布新改动都要更新产品版本，包括后端或部署脚本的更新。仅本地预览、不触发生产发布的文档改动、只验证现有部署或重试同一提交时沿用原版本。系统设置显示 `apps/frontend/package.json` 的版本及前端构建提交号。

1. 提交前按本次发布中影响最大的改动选择级别。修复或兼容性维护用 `patch`，新增兼容功能用 `minor`，不兼容变更用 `major`。在 `apps/frontend` 执行 `npm version minor --no-git-tag-version`（以新增功能为例）。同一批发布只升一次。
2. 核对 `package.json`、`package-lock.json` 顶层和根包版本一致。将本次变更写入根目录 `CHANGELOG.md` 的对应版本并注明日期。检查本地与 origin 的目标标签未被占用，随代码一起提交版本文件和变更记录。
3. 按下方流程部署，确认 Actions、Release、数据库迁移和服务检查通过，核对系统设置的产品版本及线上部署提交。构建标签 `build-…` 不能代替产品版本标签。
4. 在仓库根目录执行 `git tag -a vX.Y.Z <已验证的提交号> -m "Release vX.Y.Z"`，再执行 `git push origin refs/tags/vX.Y.Z`。用 `git ls-remote --tags origin "refs/tags/vX.Y.Z*"` 核对解引用后的提交号。仅推送本次标签。已发布的标签不移动、不覆盖。部署失败不打标签。

## 自动发布

在干净的 main 上运行 `git pull --ff-only origin main`。如果引入新提交，先复核和验证。出现分叉或验证失败时停止，禁止强推。运行 `task release` 或 `git push origin main`。推送新提交会触发 [ci-cd](../../.github/workflows/ci-cd.yml)，其他分支和标签不会部署。可手动选择 main 重建当前版本。

### 如何选择构建与部署范围

下表按实际文件差异判断。正式升版会同时修改 npm 清单和锁文件，触发完整构建，让系统设置同步显示新版本。

| 改动范围 | 行为 |
|---|---|
| 仅修改 `docs/`、`specs/` 内的 Markdown 或根目录的 README、CONTRIBUTING、CHANGELOG | 不触发生产工作流 |
| 仅修改 `scripts/pull-release.sh` 或 `scripts/test-pull-release.sh` | 跑部署测试，直接核对 ECS 的发布号、包摘要记录、数据库版本、应用版本和路由。成功时不创建 Release、不重启容器 |
| 前端页面、组件、功能、hooks、lib 或 public | 构建前端，复用上一包的 API，仅重建 Web 容器 |
| 后端 internal、cmd 的 Go 源码或 mindray.go | 运行契约生成检查和后端测试、编译 API，复用前端，仅重建 API 容器 |
| 跨端、契约、配置、依赖、打包、迁移或其他路径 | 并行完整构建，重建两端 |
| 手动运行 main | 强制完整构建与部署，包括 Goose 检查 |

`prepare` 用可追溯的最新 Release 作为基准，检查工作流、部署结论和祖先关系。在最近 50 个提交内找不到可靠基准，或复用包摘要不符、线上校验失败，均回到完整构建。单端更新仍生成完整包，ECS 基准或另一端不匹配时重建两端。切换失败仅回滚本次重建的服务。清理时保留仍被容器挂载的旧目录。

`api` 和 `build` 执行各自的测试与构建。前端编译与 Lint 并行，Next.js 按锁文件和 UTC 周次缓存，打包时按 SHA-512 校验两个 Alpine Sharp 库。独立的 [Web 依赖审计](../../.github/workflows/dependency-audit.yml) 每日 03:17 UTC 和前端 npm 清单、锁文件或 .npmrc 变化时执行，也可手动运行。

`publish` 创建 `build-<SHA>-<run-id>-<attempt>` Release 并上传归档和 SHA-256。包内 `REVISION`、`API_REVISION`、`BUILD_REVISION` 分别记录部署、API 和前端提交。仓库公开，严禁将生产配置、私钥和真实数据放进产物。

`deploy` 仅部署当前 main。Actions 通过 SSH 发送[部署脚本](../../scripts/pull-release.sh)与校验值，ECS 自行从 GitHub 下载对应版本并验证 SHA-256 和提交号。ECS 在下载前先对本次发布包测速，优先使用预计耗时最短的线路。没有可用线路或下载重试耗尽时，Actions 从该 Release 取回相同文件，校验后通过 SSH 补传，ECS 再次校验。校验或迁移失败时不会补传。新推送取消旧构建，生产部署串行执行，跳过过时提交。仅当迁移目录、脚本、Goose 二进制均与上一版本相同且数据库内全部已应用的版本号与文件逐一符合时，才跳过 Goose。查询失败或结果不一致时仍运行 Goose。保留数据库、代理、监控和服务器配置，不同步服务器 Git 工作树。

### 首次配置

- 仓库开启 Actions，允许工作流使用 `contents: write` 创建 Release。在 Settings → Secrets and variables → Actions 配置 `SSH_HOST`、`SSH_USER`、`SSH_PRIVATE_KEY`。使用可访问 Docker 和应用目录的专用账号及无交互部署密钥，端口 22。建议将独立核验过的完整 known_hosts 记录放入 `SSH_KNOWN_HOSTS`，主机名须匹配。未配置时每个新 runner 首次连接会接受新主机密钥。
- 适用于现有 Linux x86_64 ECS，根目录 `/home/kanthon/mindray`，需 Bash、curl、flock、Docker Compose v2、`deploy/.env`、可读取的现用 Compose 文件。保留现有 `mindray-db` 和 Caddy，脚本从运行中的 `mindray-api`、`mindray-web` 解析本地镜像名称并添加固定标签，沿用 API 服务记录的 Compose 配置，每次切换前将运行中 API 的 `/app/etc` 保存在服务器私有版本目录中。迁移沿用 `scripts/goose-up.sh` 的 Alpine 运行环境。ECS 优先使用 `MINDRAY_RELEASE_PROXY`，其次读取部署目录下的 `.artifacts/release-proxy`，再检查 HTTPS / ALL 代理、登录环境、Git 对 github.com 的代理和 Docker 守护进程的代理。非交互 SSH 推荐使用该文件，写入单行完整代理 URL，仅允许部署用户读写（权限 600）。凭据仅保留在服务器。站点健康检查直连本机 Caddy。
- Node 运行时、系统依赖、API 配置、代理和 Compose 拓扑变更需单独维护。日常发布无需构建或拉取应用镜像。迁移须兼容上一版程序，并在数据库变更前核对备份。

### 发布线路选择

- Actions 把 [测速程序](../../scripts/release-routes.py) 和部署脚本一起发送到 ECS。测速使用 Python 3 和 curl。已有默认代理继续参加测速。若需并行测试多个节点，在服务器将 `.artifacts/release-mihomo.yaml` 链接到部署用户可读的私有 Mihomo 配置，并安装 Mihomo 和 PyYAML。移除该链接即可恢复仅测试默认代理。
- 程序只使用配置中 `proxies` 列出的独立节点，未展开订阅提供商或代理链。每个节点使用[独立监听端口](https://wiki.metacubex.one/config/inbound/listeners/)，仅监听本机并使用临时口令。运行结束会清理临时实例，原代理和全局选线保持不变。
- 最多 8 路并发，每条线路请求本次发布包的前 256 KiB，限时 9 秒。只接受返回完整指定范围的 HTTP 206 响应。以首字节耗时加整包字节数除以实测传输速率排序。日志只显示序号、可用数量及测速结果。
- 最多试下载排名前三的线路，每条限时 75 秒，持续 12 秒低于 128 KiB/s 时提前换线。SSH 补传显示进度，限时 5 分钟。校验失败立即终止，保留线上版本。

### 验证和故障处理

推送完成后，到 Actions 检查对应提交的 deploy 日志。搜索 `[timing]` 查看各阶段耗时和退出状态。初次部署和补传部署的总时间包含 SSH 连接及远端处理，不能与 ECS 分项相加。健康检查失败后每隔 1 秒重试，最多重试 27 次。成功标志为 `Verified` 后的部署提交号、API 摘要、Web BUILD_ID 和应用构建提交号。脚本通过本机 Caddy 验证 www.mindcollect.xyz 的 /login、/dashboard 返回 200，/api/v1/user/profile 返回 401。可用下列命令复核。

```bash
gh run list --workflow ci-cd.yml --commit "$(git rev-parse HEAD)"
# 在 ECS 上
cd /home/kanthon/mindray
cat .artifacts/releases/current/REVISION
cat .artifacts/releases/current/API_REVISION
cat .artifacts/releases/current/BUILD_REVISION
cat .artifacts/releases/current/deploy/timings.log
docker exec mindray-api sha256sum /app/mindray
docker exec mindray-web cat /app/.next/BUILD_ID
```

下载或迁移失败时不切换服务。切换后核验失败时尝试恢复上一次的应用挂载，首次部署则挂载切换前从运行容器备份的程序和配置。只验证时不会修改 current。数据库不自动降级。若出现中断或回退失败，核对运行容器、数据库迁移状态和日志后处理。修复网络或密钥后可重跑失败任务。回退代码可用 git revert 提交并推送 main，先确认数据库兼容性。

### 应急手动同步

仅在自动发布已暂停且没有部署运行时使用 `scripts/deploy-ecs.sh` 或 Windows 的 `scripts/deploy-ecs.ps1`。这些脚本从本地构建并通过 SCP 上传，可能覆盖当前发布的挂载。恢复自动发布前核对服务器本地运行环境和当前版本。手动操作数据库见[数据库手册](database.md)。
