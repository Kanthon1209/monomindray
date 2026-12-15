import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";

const [mode, commit] = process.argv.slice(2);
const run = (command, ...args) => execFileSync(command, args, {
  encoding: "utf8", timeout: 30000,
}).trim();

function preflight() {
  if (run("git", "branch", "--show-current") !== "main" ||
      run("git", "rev-parse", "HEAD") !== commit ||
      run("git", "status", "--porcelain")) {
    throw new Error("Release requires a clean main branch at " + commit);
  }
  mkdirSync("deploy/artifacts", { recursive: true });
}

async function verify() {
  const host = process.env.MINDRAY_SSH_HOST || "mindray";
  const site = new URL(process.env.MINDRAY_SITE_URL || "https://www.mindcollect.xyz");
  const hash = createHash("sha256").update(readFileSync("deploy/artifacts/mindray-api")).digest("hex");
  const build = readFileSync("apps/frontend/.next/BUILD_ID", "utf8").trim();
  const remote = run("git", "ls-remote", "origin", "refs/heads/main").split(/\s+/)[0];
  if (remote !== commit) throw new Error("origin/main differs from the release commit");

  for (let attempt = 1; ; attempt++) {
    try {
      const actual = run("ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=8", host,
        "docker exec mindray-api sha256sum /app/mindray && docker exec mindray-web cat /app/.next/BUILD_ID");
      const [api, , web] = actual.split(/\s+/);
      if (hash !== api || build !== web) throw new Error("Running API or Web version mismatch");
      for (const [path, expected] of [["/login", 200], ["/dashboard", 200], ["/api/v1/user/profile", 401]]) {
        const response = await fetch(new URL(path, site), { signal: AbortSignal.timeout(10000), redirect: "manual" });
        await response.body?.cancel();
        console.log(path, response.status);
        if (response.status !== expected) throw new Error(path + " expected " + expected);
      }
      console.log("Verified", commit, site.origin, "Web", build, "API", hash);
      return;
    } catch (error) {
      if (attempt >= 4) throw error;
      console.warn("Verification retry:", error.message);
      await wait(3000);
    }
  }
}

if (mode === "preflight") preflight();
else if (mode === "verify") await verify();
else throw new Error("Expected preflight or verify");
