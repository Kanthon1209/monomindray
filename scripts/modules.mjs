// Local navigation and change review. No npm install required.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const index = "docs/architecture/modules.md";
const [mode, ...args] = process.argv.slice(2);
if (mode === "--where") {
  const term = (process.env.MINDRAY_MODULE_QUERY || args.join(" ")).trim().toLowerCase();
  const rows = readFileSync(index, "utf8").split(/\r?\n/).filter(line => line.startsWith("| ")).slice(1);
  if (!term) {
    console.log("task where -- 关键词\n" + rows.map(row => row.split("|")[1].trim()).join(" · "));
  } else {
    const aliases = { 问卷: "surveys/", 审批: "审核", 活动: "发放", 采集员: "采集", 登录: "认证" };
    const terms = term.split(/\s+/).map(word => word.replace(/^问卷(?=.)/, ""));
    const hits = rows.filter(row => terms.every(word =>
      [word, aliases[word]].some(value => value && row.toLowerCase().includes(value))));
    console.log(hits.length ? "业务 | apps/frontend/features | apps/backend/internal\n" + hits.join("\n")
      : "索引无匹配。请按符号搜索，或运行 task where 查看业务名称。");
  }
  process.exit(0);
}

const staged = mode === "--staged";
function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
}
function names(...args) {
  return git(...args).split("\0").filter(Boolean);
}
const changes = new Set(names("diff", ...(staged ? ["--cached"] : []),
  "--name-only", "--no-renames", "--diff-filter=ACM", "-z", "HEAD", "--", "apps"));
if (!staged) {
  for (const file of names("ls-files", "--others", "--exclude-standard", "-z", "--", "apps")) changes.add(file);
}
const length = text => text.split("\n").length - Number(text.endsWith("\n"));
const warnings = [];
let checked = 0;
for (const file of changes) {
  if (!/^apps\/(frontend\/(app|lib|components|features|hooks)\/.+\.tsx?|backend\/internal\/.+\.go)$/.test(file)) continue;
  if (/(_test\.go|\.d\.ts|\.(spec|test)\.tsx?)$/.test(file)) continue;
  if (!staged && !existsSync(file)) continue;
  const text = staged ? git("show", ":" + file) : readFileSync(file, "utf8");
  checked++;
  const limit = /\/page\.tsx?$/.test(file) ? 100 : 500;
  const current = length(text);
  if (current > limit) {
    const previous = git("ls-tree", "HEAD", "--", file) ? length(git("show", "HEAD:" + file)) : 0;
    if (current > previous) warnings.push(file + "  " + previous + " → " + current + " 行，建议 ≤ " + limit);
  }
  if (file === "apps/frontend/lib/business.ts" || /["']@\/lib\/business["']/.test(text)) {
    console.error(file + " 请改用 features 下对应领域的模块。");
    process.exitCode = 1;
  }
}
if (warnings.length) console.warn("请检查能否按职责拆分（仅提醒）\n" + warnings.join("\n"));
if (!staged) console.log("已检查 " + checked + " 个变更源码文件，" + warnings.length + " 条提醒。");
