# 开发协作

从[项目入口](readme.md)准备环境。前端使用 Node 22 和 npm 锁文件，Go 版本见 [go.mod](apps/backend/go.mod)。自动化助手共同遵循 [AGENTS.md](AGENTS.md)。

## 变更流程

1. 核对分支、工作区和目标。跨会话工作用[任务看板](docs/planning/BOARD.md)记录范围和验收条件。
2. 让每次提交聚焦一个目的。修改接口时同步检查前后端；修改业务规则时记录边界条件和验证样例。
3. 按下表检查，再用 `git diff --cached --check` 和 `git diff --cached --stat` 复核暂存内容。避免 `git add .`。
4. 提交建议采用 `类型(范围): 简短说明`，例如 `fix(survey): 修正草稿保存状态`。常用类型为 feat、fix、refactor、test、docs、chore。
5. 按[部署手册](docs/operations/deployment.md)核对发布结果。提交、同步 ECS 和推送 Git 是三个独立操作。

| 变更 | 建议验证 |
|---|---|
| Go | task test，apps/backend 下执行 go vet ./... |
| 前端 | npm --prefix apps/frontend run lint 和 run build，实际走查受影响界面 |
| 跨端 | task check 和 task build，核对请求、响应和错误场景 |
| 迁移 | 独立测试库验证增量升级及空库初始化，记录备份和恢复方式 |
| 文档与工具 | 检查相对链接、命令列表、参数预演和脚本语法 |

## 文件归属

- 单次查询放 tmp/。可复用脚本放 scripts/，注明输入、目标环境和写入影响。数据库结构变更放 apps/backend/migrations/。
- 新的本地产物放 .artifacts/。现有打包脚本继续使用 deploy/artifacts/、deploy/*.tgz 和 apps/frontend/.next/。它们均不入库。
- 环境变量模板只保留示例值。真实配置保存在各环境本地。新增业务数据放忽略的 data/，测试用脱敏样本。现有 scripts/data/ 例外见[数据说明](scripts/data/README.md)。
- 变更发布方式时同步更新项目入口和运维手册。重要技术选择记录背景、决定和影响。
