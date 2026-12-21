# 开发协作

从[项目入口](readme.md)准备环境。前端使用 Node 22 和 npm 锁文件，Go 版本见 [go.mod](apps/backend/go.mod)。自动化助手共同遵循 [AGENTS.md](AGENTS.md)。

## AI 接手与模块检查

根目录 AGENTS.md 是共同规则。Cursor、Claude Code、Gemini CLI 和 Copilot 的入口指向它。工具未自动加载时，首条任务补上“先读根目录和目标目录的 AGENTS.md，按业务索引定位，只读取必要代码”。交接只需写目标、改动路径、验证结果和未决项，无需粘贴聊天历史。

- 用 `task where -- 问卷审批` 查入口，再用 `rg -n "onApprove" apps/frontend/features/surveys/review` 定位函数。没有 Task 时用 `node scripts/modules.mjs --where 问卷审批`。
- `task modules:check` 检查相对 HEAD 的变更和新文件。Git 提交钩子只检查暂存版本。两者都只读前端业务源码和 Go internal 源码，跳过测试和生成目录。
- 页面入口超过 100 行、其他文件超过 500 行且较上次提交增长时提醒。按独立职责拆分，保留内聚实现。旧的 `apps/frontend/lib/business.ts` 和对 `@/lib/business` 的引用会被拦截。
- 新克隆的仓库需要 Node.js。先用 `git config --get core.hooksPath` 和 `git rev-parse --git-path hooks` 检查已有钩子。没有自定义钩子时执行 `git config --local core.hooksPath .githooks`。已有钩子时在原 pre-commit 中接入 `node scripts/modules.mjs --staged` 并传递失败状态。仅在此前未配置时可用 `git config --local --unset core.hooksPath` 恢复默认。

## 变更流程

1. 核对分支、工作区和目标。跨会话工作用[任务看板](docs/planning/BOARD.md)记录范围和验收条件。
2. 让每次提交聚焦一个目的。修改接口时同步检查前后端；修改业务规则时记录边界条件和验证样例。
3. 按下表检查，再用 `git diff --cached --check` 和 `git diff --cached --stat` 复核暂存内容。避免 `git add .`。
4. 正式发布新改动前，按[版本管理](docs/operations/deployment.md#版本管理)同步更新产品版本、锁文件和变更记录。复核暂存差异，按下方提交规范提交。
5. 部署前在干净的 main 执行 `git pull --ff-only origin main`，有更新时复核并重新验证。分叉、同步或验证失败时停止发布，禁止强推。`task release` 或推送 main 会触发自动部署，按[部署手册](docs/operations/deployment.md)核对该次 Actions 结果。
6. 生产验证通过后，给已验证的提交创建带注释的产品版本标签，仅向 origin 推送该标签并核对远端提交号。

## 提交规范

- 必须使用英文 Conventional Commits。标题格式为 `type(scope): imperative summary`。范围使用小写模块名，摘要以小写祈使动词开头，说明具体变更。标题最多 88 个字符，末尾不加句号。
- 类型按用途选择 `feat`、`fix`、`refactor`、`perf`、`style`、`docs`、`test`、`build`、`ci`、`chore` 或 `revert`。
- 正文与标题空一行，用英文说明原因、影响和必要的迁移步骤。破坏性变更在范围后加 `!`，并用 `BREAKING CHANGE:` 尾注说明影响。保留关联工单及共同作者尾注。
- 合并提交同样遵守格式，保留 PR 编号。示例为 `chore(merge): integrate dashboard filters (#29)`。普通提交示例为 `fix(surveys): preserve draft status after saving`。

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
