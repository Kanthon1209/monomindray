# 前端

- 遵循根目录 AGENTS.md。路由入口以 100 行以内为目标。业务 UI、状态、规则、请求按职责放在 features 下。参考 features/surveys/templates，简单功能按需建文件。
- 只将跨领域复用的基础组件放在 components，共用工具放 lib。避免整目录聚合导出和互相依赖。
- 请求复用 lib/api.ts 或 lib/authorized-api.ts，传操作名并引用生成类型。页面模型转换留在对应领域。

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
