# Mindray 开发约定

本文件是所有开发助手的共同入口。只读目标目录链上适用的 AGENTS.md。

## 开始工作

- 先看 `git status --short`。用 `task where -- 审核` 或在[模块索引](docs/architecture/modules.md)搜索关键词。先定位符号、调用点和相关行，再按需扩展。只在接续任务时查[看板](docs/planning/BOARD.md)对应行。
- 默认不整读生成物、锁文件、原始数据、历史迁移或长日志。查接口用 `task api:list -- 关键词` 和 `task api:show -- 操作名`，跨接口再看 contracts/modules 对应文件。输出只保留相关片段、首个错误和验证结论。

## 模块边界

- 一个模块负责一个业务动作。先复用已有实现，新增独立职责时就近拆分，避免跨业务大文件、无意义转发和为凑行数切碎代码。
- 前端页面只组装路由，业务放 apps/frontend/features/<领域>，直接导入所需模块。后端在 apps/backend/internal 现有包内按领域和动作分文件。禁止恢复 lib/business.ts。
- 接口变更按[契约指南](contracts/README.md)生成并检查，提交生成物。数据库变更追加迁移。新增或移动业务入口时同步更新模块索引。

## 产品文案

页面、标签、占位符、提示、空状态和通知只使用简短业务语言。禁止展示内部字段、保留键、schema、实现说明、开发建议、架构警告和面向 AI 的提示。技术说明放在注释或文档。

## 完成工作

1. 按改动范围验证。只暂存本次修改，保留用户改动。运行 `task modules:check`，复核提示和暂存差异。交接时只记录目标、路径、验证结果和剩余问题。
2. 完成修改后自动在本地提交，无需询问。严格遵守[提交规范](CONTRIBUTING.md#提交规范)。标题和正文使用英文 Conventional Commits，标题采用 `type(scope): imperative summary`，例如 `fix(branding): use the official Mindray favicon`，不超过 88 个字符，末尾不加句号。
3. 每次部署前，在干净的 main 上先执行 `git pull --ff-only origin main`，如有新提交，复核合入内容并重新验证。分支分叉、同步或验证失败时停止发布，保留本地改动，禁止强推或向 legacy 推送。
4. 按[部署手册](docs/operations/deployment.md)发布，无需询问。全量应用发布用 `task release`，由任务推送后部署。单服务发布前先 `git push origin main`，核对 origin/main 与已验证的 HEAD 一致，再部署对应服务。核验迁移、线上构建和服务状态。日常部署不依赖 Actions。
5. 无文件变更、仅咨询或只读审查时跳过提交和部署。

汇报改动、验证结果、提交号、部署状态和剩余风险。不得将真实环境配置、凭据、原始业务记录或构建包写入提交和日志。
