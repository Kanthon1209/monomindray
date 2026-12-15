# API 契约

[OpenAPI 3.1](openapi.json) 描述当前 Go HTTP API。由[路由注册](../apps/backend/internal/handler/routes.go)、处理函数和 [Go 类型](../apps/backend/internal/types/types.go) 生成。旧 mindray.api 仅保留历史定义，禁止据此覆盖处理函数。

## 改接口时

1. 修改 Go 路由、处理函数和 DTO。使用有名称的请求与响应结构，使用 path、form 和 json 标签分别表示路径、查询、请求体字段。
2. 在仓库根目录运行 `task api:generate`。首次使用先执行 `task setup`。生成器有独立 Go 模块，不参与 API 服务构建，无需数据库。
3. 查看 openapi.json、[前端类型](../apps/frontend/generated/api.d.ts)和[路由表](../apps/frontend/generated/routes.ts)的差异。若路由数量变化，同时核对访问范围和[覆盖测试](generator/main_test.go)。
4. 更新调用方并执行 `task api:check`。该命令对比生成结果、运行生成器测试与前端类型检查，不覆盖文件。将三份产物和实现一起提交。`task check` 和手动 Actions 工作流也会验证契约。

## 前端调用

```ts
import { apiFetch } from "@/lib/authorized-api";

const { data, error } = await apiFetch("GetHospital", { path: { id } });
```

[请求层](../apps/frontend/lib/api.ts) 按操作名推断参数与成功响应，统一处理 HTTP 方法、路径编码、查询参数和 JSON。需处理特殊状态码的场景直接使用 request，先判断 resp.ok 再读 JSON。204 没有响应体。页面模型可保留字符串 ID、展示默认值及旧字段适配。

## 边界

- 生成器识别当前 AddRoutes、WithMiddlewares、httpx.Parse、OkJsonCtx 和 204 写法。新增注册方式、手工参数解析、特殊响应或中间件时同步扩展生成器和测试。审批与预览的可选请求体、删除模板的 force 参数有显式处理。
- bearerAuth 表示登录，x-admin-only 标识管理员路由。错误模型描述应用层 code、msg，中间件可能返回空响应。
- 动态问卷 schema、答案和档案保留开放类型。TypeScript 检查不验证线上 JSON，业务校验、空集合序列化和旧数据兼容仍需业务测试。差异检查能发现生成物过期，不能判断所有变更是否向后兼容。
