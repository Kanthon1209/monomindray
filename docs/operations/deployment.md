# ECS 发布手册

## 选择入口

明确要求推送并发布时，在已提交且干净的 main 上运行 `task release`。可用 `task --dry release` 预演。日常 `task deploy` 仍不推送。

release 本机交叉编译 API、执行 npm ci 并构建 Web，复核提交后推送到 origin/main，复用产物部署 API 和 Web，默认执行 Goose 待处理迁移，保持 pgAdmin 状态。随后比对远端提交、API SHA-256 和 Web BUILD_ID，检查登录页、看板与未登录用户接口。自定义站点需设置 MINDRAY_SITE_URL。

步骤失败时停止，已完成的推送和迁移不会撤销。核验失败会自动重试，单独复核可在同一构建目录运行 `node scripts/release.mjs verify <完整提交号>`。

| 入口 | 作用 |
|---|---|
| [PowerShell](../../scripts/deploy-ecs.ps1) | Windows 默认路径。all 更新 api、web、pgadmin，重建 pgpass |
| [Bash](../../scripts/deploy-ecs.sh) | Linux / macOS。all 更新 api、web |
| [Goose](../../scripts/goose-up.sh) | 在 ECS 等待数据库并执行迁移，详见[数据库操作](database.md) |
| [Actions](../../.github/workflows/ci-cd.yml) | 手动发布 GHCR 镜像，仅 main 会同步 ECS 和重置远端工作树 |
| [旧档案脚本](../../deploy/_apply_archive_deploy.sh) | 直接执行历史 SQL，排除在日常发布之外 |

## 日常快同步

1. 检查本地提交、工作区和目标。默认 SSH 别名 mindray，目录 /home/kanthon/mindray，可用 MINDRAY_SSH_HOST、MINDRAY_REMOTE_DIR 覆盖。保留服务器 deploy/.env。
2. 用 `task --dry deploy` 核对入口。实际执行 `task deploy`、`task deploy:api` 或 `task deploy:web`。三者默认都启动 PostgreSQL 并执行待应用迁移。单服务目标也会打包共享配置和迁移文件，Compose 可能启动依赖。
3. 脚本本机构建 Linux Go 程序和 Next.js standalone，打包 SCP 上传，远端解压、迁移并用 Compose 更新目标。依赖锁变化先运行 `task setup`。避免并发执行。
4. 确认目标容器运行，按实际域名检查页面、重定向和只读 API 的预期响应。脚本中的 dashboard 请求允许失败，DONE 不能证明业务正常。现有 smoke 脚本包含写操作，勿直接用于线上只读检查。

如需跳过迁移，直接使用 PowerShell 的 -SkipMigrate 或 Bash 的 SKIP_MIGRATE=1。-SkipBuild 或 SKIP_BUILD=1 会复用旧产物，需先核对来源。

## 异常处理

记录提交号、目标、失败步骤和迁移状态。远端覆盖解压不会清理旧文件。同步失败后先检查容器和数据库实际状态。恢复旧应用前确认数据库兼容，再使用已验证的旧产物或对应提交重新构建。暂未实现自动回滚。
