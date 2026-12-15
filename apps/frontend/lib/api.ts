import type { components, operations } from "@/generated/api";
import { routes } from "@/generated/routes";

export type Schema = components["schemas"];
type Operation = keyof operations;
type Json<T> = T extends { content: { "application/json": infer Value } } ? Value : never;
type Result<K extends Operation> = operations[K]["responses"] extends { 200: infer R }
  ? Json<R>
  : void;
type Body<K extends Operation> = Json<NonNullable<operations[K]["requestBody"]>>;
type Params<K extends Operation> = operations[K]["parameters"];
// IDs in the view models are strings. Accept both representations in URLs.
type UrlValues<T> = { [P in keyof T]: number extends T[P] ? T[P] | string : T[P] };
type Options<K extends Operation> = {
  token?: string;
  omitAll?: boolean;
} & (Params<K> extends { path: infer P } ? { path: UrlValues<P> } : { path?: never }) &
  (Params<K> extends { query: infer Q }
    ? { query: UrlValues<Q> }
    : { query?: UrlValues<Params<K>["query"]> }) &
  (operations[K] extends { requestBody: unknown } ? { body: Body<K> } : { body?: Body<K> });

type ApiResponse<K extends Operation> = Omit<Response, "json"> & { json(): Promise<Result<K>> };

export function request<K extends Operation>(operation: K, options: Options<NoInfer<K>>) {
  const [method, template] = routes[operation];
  const params: Record<string, unknown> = options.path ?? {};
  const path = template.replace(/\{(\w+)\}/g, (_, name: string) => {
    if (params[name] == null) throw new Error("Missing path parameter: " + name);
    return encodeURIComponent(String(params[name]));
  });
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value != null && value !== "" && (value !== "all" || !options.omitAll))
      query.set(key, String(value));
  }
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (options.token) headers.Authorization = "Bearer " + options.token;
  return fetch(query.size ? path + "?" + query : path, {
    method,
    headers,
    body: JSON.stringify(options.body),
  }) as Promise<ApiResponse<K>>;
}

export type RequestOptions<K extends Operation> = Options<K>;
export type ApiResult<K extends Operation> = Result<K>;
export type ApiOperation = Operation;
