// Derive standalone domain specs and focused views from the generated HTTP contract.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const root = new URL("./", import.meta.url);
const spec = JSON.parse(readFileSync(new URL("openapi.json", root), "utf8"));
const [mode, ...args] = process.argv.slice(2);
const query = (process.env.MINDRAY_API_QUERY || args.join(" ")).trim();

function domain(path) {
  const route = path.replace(/^\/api\/v1\//, "");
  if (/^hospitals\/\{id\}\/devices(?:\/|$)/.test(route)) return "devices";
  if (/^hospitals\/\{id\}\/assays(?:\/|$)/.test(route)) return "assays";
  if (/^admin\/password-reset-requests(?:\/|$)/.test(route)) return "auth";
  if (/^admin\/users(?:\/|$)/.test(route)) return "users";
  if (/^me\/survey-(?:assignments|submissions)(?:\/|$)/.test(route)) return "surveys";
  const group = new Map([
    ["auth", "auth"], ["user", "users"], ["hospitals", "hospitals"],
    ["dashboard", "hospitals"], ["customers", "customers"], ["devices", "devices"],
    ["catalog", "catalog"], ["assay-projects", "assays"], ["surveys", "surveys"],
    ["collectable-fields", "surveys"], ["eqa", "eqa"],
  ]).get(route.split("/")[0]);
  if (!group) throw new Error("Assign an API module for " + path);
  return group;
}

const groups = new Map();
const operations = [];
for (const [path, methods] of Object.entries(spec.paths)) {
  const group = domain(path);
  if (!groups.has(group)) groups.set(group, {});
  groups.get(group)[path] = methods;
  for (const [method, op] of Object.entries(methods)) {
    operations.push({ group, path, method, op });
  }
}

// Mark before descending so a recursive tree is included exactly once.
function subset(group, paths) {
  const schemas = {};
  function visit(value) {
    if (!value || typeof value !== "object") return;
    if (value.$ref) {
      const name = value.$ref.match(/^#\/components\/schemas\/([^/]+)$/)?.[1];
      if (!name || !Object.hasOwn(spec.components.schemas, name)) {
        throw new Error("Unresolved reference " + value.$ref);
      }
      if (!Object.hasOwn(schemas, name)) {
        schemas[name] = spec.components.schemas[name];
        visit(schemas[name]);
      }
    }
    for (const child of Object.values(value)) visit(child);
  }
  visit(paths);
  return {
    ...spec, info: { ...spec.info, title: spec.info.title + " / " + group },
    paths, components: { securitySchemes: spec.components.securitySchemes, schemas },
  };
}

function describe({ group, path, method, op }) {
  return [group, op.operationId, method.toUpperCase(), path].join("  ");
}

if (mode === "list" || mode === "show") {
  const term = query.toLowerCase();
  const hits = operations.filter(row => {
    if (mode === "show") return row.op.operationId === query;
    if (groups.has(term)) return row.group === term;
    return describe(row).toLowerCase().includes(term);
  });
  if (!hits.length) {
    console.error("未找到接口，请用 task api:list -- 关键词 查询操作名。");
    process.exitCode = 1;
  } else if (mode === "list") {
    console.log(hits.map(describe).join("\n"));
  } else {
    const { group, path, method, op } = hits[0];
    const doc = subset(group, { [path]: { [method]: op } });
    console.log(describe(hits[0]));
    console.log(op["x-admin-only"] ? "管理员" : op.security ? "登录用户" : "公开");
    for (const p of op.parameters ?? []) {
      console.log(p.in, p.name, p.required ? "必填" : "可选", JSON.stringify(p.schema));
    }
    if (op.requestBody) console.log("body", op.requestBody.required ? "必填" : "可选",
      JSON.stringify(op.requestBody.content["application/json"].schema));
    for (const [status, res] of Object.entries(op.responses)) {
      console.log(status, JSON.stringify(res.content?.["application/json"].schema ?? res.description));
    }
    for (const [name, schema] of Object.entries(doc.components.schemas)) {
      console.log(name, JSON.stringify(schema));
    }
  }
} else if (mode === "generate" || mode === "check") {
  const dir = new URL("modules/", root);
  if (mode === "generate") mkdirSync(dir, { recursive: true });
  const files = new Set(readdirSync(dir).filter(f => f.endsWith(".json")));
  for (const [group, paths] of groups) {
    const file = group + ".json";
    const url = new URL(file, dir);
    const expected = JSON.stringify(subset(group, paths), null, 2) + "\n";
    if (mode === "generate") writeFileSync(url, expected);
    else if (!files.has(file) || readFileSync(url, "utf8") !== expected) {
      console.error(file + " 过期或缺失，请运行 task api:generate");
      process.exitCode = 1;
    }
    files.delete(file);
  }
  if (files.size) throw new Error("Review obsolete API modules: " + [...files].join(", "));
  console.log(groups.size + " modules, " + operations.length + " operations");
} else {
  throw new Error("Expected generate, check, list or show");
}
