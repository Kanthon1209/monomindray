# 系统架构

浏览器经 [Caddy](../../deploy/Caddyfile) 访问 Next.js，/api/ 请求保留路径转发到 Go API。后端使用 PostgreSQL。配置中的服务是否启动，以目标环境的 Compose 状态为准。

## 修改一个接口时

1. 从 [OpenAPI](../../contracts/openapi.json) 定位操作，在 [routes.go](../../apps/backend/internal/handler/routes.go) 查处理函数和中间件。改动后按[契约指南](../../contracts/README.md)重新生成并检查。
2. 顺着 apps/backend/internal 的 handler、logic、model 核对参数、业务约束和持久化。请求与响应结构按领域放在 [types](../../apps/backend/internal/types)。
3. 前端从 apps/frontend/app 定位路由，按[业务代码索引](modules.md)查找 features 下的请求、状态与组件。通用组件仍位于 components。
4. 改表结构时在 apps/backend/migrations 追加 SQL；核对旧版本程序是否仍可读写。

## 运行环境

| 配置 | 产物来源 |
|---|---|
| [本地开发](../../deploy/docker-compose.dev.yml) | apps 下的 Dockerfile 从源码构建 |
| [ECS 快同步](../../deploy/docker-compose.ecs.yml) | deploy 下的 Dockerfile 封装本地预编译产物 |
| [镜像发布](../../deploy/docker-compose.yml) | 由手动工作流发布的 GHCR 镜像 |

监控配置位于 deploy/observability。当前快同步目标未包含整套监控服务。
