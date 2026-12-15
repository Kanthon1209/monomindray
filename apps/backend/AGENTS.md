# 后端

遵循根目录 AGENTS.md。先从 internal/handler/routes.go 搜索目标操作，沿对应函数追踪。

- handler 解析输入和输出，logic 处理业务，model 处理数据访问，types 定义传输结构。沿用已有包，按业务动作命名，例如 survey_review.go。
- 同一功能只读涉及的层。将审批、写回和撤销等独立动作分开。不要为小改动创建新服务或重排无关文件。
- 复用现有 DTO，保留 JSON、form、path 标签语义。历史 mindray.api 不作为生成入口。
