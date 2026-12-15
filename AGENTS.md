# Mindray 开发约定

本文件是 Codex、Cursor 和其他开发助手共用的项目约定。先读对应子目录的 AGENTS.md。前端还要遵守 [Next.js 版本说明](apps/frontend/AGENTS.md)。

## 开始工作

- 先查 git status 和相关代码。保留用户的未提交修改，只暂存本次任务的文件或变更块。
- 查阅[文档索引](docs/README.md)和[任务看板](docs/planning/BOARD.md)。按[业务代码索引](docs/architecture/modules.md)定位功能，先读相关模块，按需追踪依赖。看板只记录计划，不自动授权执行下一项。
- 代码遵循所在模块惯例。改动接口时按[契约指南](contracts/README.md)运行 `task api:generate` 和 `task api:check`，提交生成物。涉及数据库时追加迁移，保留已执行迁移。

## 产品文案

页面、标签、占位符、提示、空状态和通知只使用简短业务语言。禁止展示内部字段、保留键、schema、实现说明、开发建议、架构警告和面向 AI 的提示。技术说明放在注释或文档。

## 完成工作

1. 按[协作规范](CONTRIBUTING.md)验证变更，报告失败与未运行项目。更新受影响的文档和对应任务。
2. 完成代码或配置修改后自动在本地提交，使用简洁的提交说明，无需询问。
3. 默认随后通过 scripts/deploy-ecs.ps1 同步 ECS，无需询问。按[部署手册](docs/operations/deployment.md)核对工作区、迁移与服务结果。遇到阻塞如实报告，不能以脚本结束代替上线验证。
4. 只有用户明确要求 push 或同步远程 Git 时才推送到 origin。禁止向 legacy 远端推送。日常部署不依赖 Actions。
5. 无文件变更、仅咨询或只读审查时跳过提交和部署。

汇报改动、验证结果、提交号、部署状态和剩余风险。不得将真实环境配置、凭据、原始业务记录或构建包写入提交和日志。
