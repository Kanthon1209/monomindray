// Install only the two Alpine libraries missing from the glibc standalone tree.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const lock = JSON.parse(readFileSync(new URL("../apps/frontend/package-lock.json", import.meta.url)));
for (const name of ["sharp-linuxmusl-x64", "sharp-libvips-linuxmusl-x64"]) {
  const { version, integrity } = lock.packages[`node_modules/@img/${name}`];
  const url = `https://registry.npmjs.org/@img/${name}/-/${name}-${version}.tgz`;
  const data = execFileSync("curl", ["-fsSL", "--retry", "3", url], { maxBuffer: 32 * 1024 * 1024 });
  if ("sha512-" + createHash("sha512").update(data).digest("base64") !== integrity) {
    throw new Error(`Integrity mismatch for @img/${name}`);
  }
  const dest = join(process.argv[2], name);
  mkdirSync(dest, { recursive: true });
  execFileSync("tar", ["-xzf", "-", "--strip-components=1", "-C", dest], { input: data });
}
