import { getAuthToken, readError } from "@/lib/auth";
import { request, type ApiOperation, type ApiResult, type RequestOptions } from "@/lib/api";

export async function apiFetch<K extends ApiOperation>(
  operation: K,
  options: RequestOptions<NoInfer<K>>,
): Promise<{ data?: ApiResult<K>; error?: string; status?: number }> {
  const token = getAuthToken();
  if (!token) return { error: "未登录", status: 401 };
  try {
    const resp = await request(operation, { ...options, token });
    if (!resp.ok) return { error: await readError(resp), status: resp.status };
    if (resp.status === 204) return {};
    return { data: await resp.json() };
  } catch {
    return { error: "网络错误，请检查服务是否启动" };
  }
}
