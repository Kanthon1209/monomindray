# ECS 发布手册

## 版本管理

- 产品版本以 `apps/frontend/package.json` 的 version 为准。系统设置显示该版本及构建时的前端提交号。仅部署 API 时，前端提交号不变。
- 正式发布前在 apps/frontend 下执行 `npm version patch --no-git-tag-version` 同步版本和锁文件。修复使用 patch，新增兼容功能使用 minor，不兼容变更使用 major。0.x 为迭代期，稳定后再确定 1.0.0。
- 将 CHANGELOG.md 的未发布内容归入对应版本，随代码一起提交。日常预览可沿用产品版本，用提交号区分。
- 按下方流程推送、部署、验证。正式发布成功后给已验证的提交创建带注释的 vX.Y.Z 标签，仅向 origin 推送该标签。已发布的标签不移动、不覆盖。

## 自动发布

在干净的 main 上运行 `git pull --ff-only origin main`。如果引入新提交，先复核和验证。出现分叉或验证失败时停止，禁止强推。运行 `task release` 或 `git push origin main`。推送新提交会触发 [ci-cd](../../.github/workflows/ci-cd.yml)，其他分支和标签不会部署。可手动选择 main 重建当前版本。

1. **prepare** 始终测试部署、回滚与产物复用。仅当单次推送相对上一提交只改动 `scripts/pull-release.sh`、`scripts/test-pull-release.sh` 或本手册，且上一提交的工作流和部署均成功时，才尝试复用。下载对应 Release 并核对 GitHub 提供的 SHA-256、包内提交号和构建标记。任何条件不满足时从源码构建。手动运行也会完整构建。
2. **api 和 build** 并行执行后端测试、契约检查和前端构建。前端同时执行类型检查、编译和 Lint，全部通过后才能发布。Next.js 按锁文件和 UTC 周次缓存编译结果。打包时只额外下载两个 Alpine Sharp 库，按锁文件校验 SHA-512。npm 审计独立报告。仓库公开，严禁将生产配置、私钥和真实数据放进产物。
3. **publish** 创建独立的 `build-<SHA>-<run-id>-<attempt>` Release，上传 `mindray-linux-amd64.tar.gz` 和 `.sha256`。正式版本标签单独管理。
   包内 `REVISION` 是本次部署提交，`BUILD_REVISION` 是 API 和前端的源码提交。复用时保留原始构建号，设置页显示该构建号。

4. **deploy** 仅部署当前 main。Actions 通过 SSH 发送[部署脚本](../../scripts/pull-release.sh)与校验值，ECS 自行从 GitHub 下载对应版本并验证 SHA-256 和提交号。未配置代理、下载中断或超过 35 秒时，Actions 从该 Release 取回相同文件，校验后通过 SSH 补传，ECS 再次校验。校验或迁移失败时不会补传。新推送取消旧构建，生产部署串行执行，跳过过时提交。用 Goose 执行待处理迁移，再挂载新程序并重建 API 和 Web 容器。保留数据库、代理、监控和服务器配置，不同步服务器 Git 工作树。

### 首次配置

- 仓库开启 Actions，允许工作流使用 `contents: write` 创建 Release。在 Settings → Secrets and variables → Actions 配置 `SSH_HOST`、`SSH_USER`、`SSH_PRIVATE_KEY`。使用可访问 Docker 和应用目录的专用账号及无交互部署密钥，端口 22。建议将独立核验过的完整 known_hosts 记录放入 `SSH_KNOWN_HOSTS`，主机名须匹配。未配置时每个新 runner 首次连接会接受新主机密钥。
- 适用于现有 Linux x86_64 ECS，根目录 `/home/kanthon/mindray`，需 Bash、curl、flock、Docker Compose v2、`deploy/.env`、可读取的现用 Compose 文件。保留现有 `mindray-db` 和 Caddy，脚本从运行中的 `mindray-api`、`mindray-web` 解析本地镜像名称并添加固定标签，沿用 API 服务记录的 Compose 配置，每次切换前将运行中 API 的 `/app/etc` 保存在服务器私有版本目录中。迁移沿用 `scripts/goose-up.sh` 的 Alpine 运行环境。ECS 优先使用 `MINDRAY_RELEASE_PROXY`，其次读取部署目录下的 `.artifacts/release-proxy`，再检查 HTTPS / ALL 代理、登录环境、Git 对 github.com 的代理和 Docker 守护进程的代理。非交互 SSH 推荐使用该文件，写入单行完整代理 URL，仅允许部署用户读写（权限 600）。凭据仅保留在服务器。站点健康检查直连本机 Caddy。
- Node 运行时、系统依赖、API 配置、代理和 Compose 拓扑变更需单独维护。日常发布无需构建或拉取应用镜像。迁移须兼容上一版程序，并在数据库变更前核对备份。

### 验证和故障处理

推送完成后，到 Actions 检查对应提交的 deploy 日志。搜索 `[timing]` 查看各阶段耗时和退出状态。初次部署和补传部署的总时间包含 SSH 连接及远端处理，不能与 ECS 分项相加。健康检查失败后每隔 1 秒重试，最多重试 27 次。成功标志为 `Verified` 后的部署提交号、API 摘要、Web BUILD_ID 和应用构建提交号。脚本通过本机 Caddy 验证 www.mindcollect.xyz 的 /login、/dashboard 返回 200，/api/v1/user/profile 返回 401。可用下列命令复核。

```bash
gh run list --workflow ci-cd.yml --commit "$(git rev-parse HEAD)"
# 在 ECS 上
cd /home/kanthon/mindray
cat .artifacts/releases/current/REVISION
cat .artifacts/releases/current/BUILD_REVISION
cat .artifacts/releases/current/deploy/timings.log
docker exec mindray-api sha256sum /app/mindray
docker exec mindray-web cat /app/.next/BUILD_ID
```

下载或迁移失败时不切换服务。切换后核验失败时尝试恢复上一次的应用挂载，首次部署则挂载切换前从运行容器备份的程序和配置。数据库不自动降级。若出现中断或回退失败，核对运行容器、数据库迁移状态和日志后处理。修复网络或密钥后可重跑失败任务。回退代码可用 git revert 提交并推送 main，先确认数据库兼容性。

### 应急手动同步

仅在自动发布已暂停且没有部署运行时使用 `scripts/deploy-ecs.sh` 或 Windows 的 `scripts/deploy-ecs.ps1`。这些脚本从本地构建并通过 SCP 上传，可能覆盖当前发布的挂载。恢复自动发布前核对服务器本地运行环境和当前版本。手动操作数据库见[数据库手册](database.md)。
