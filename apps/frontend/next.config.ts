import { execFileSync } from "node:child_process";
import type { NextConfig } from "next";
import { version } from "./package.json";

function buildRevision() {
  const sha = process.env.BUILD_COMMIT;
  if (sha && /^[a-f0-9]{40}$/i.test(sha)) return sha.slice(0, 8);
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim().slice(0, 8);
  } catch {
    // Source archives may have no Git metadata.
    return "";
  }
}

const apiUpstream =
  process.env.API_UPSTREAM ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://localhost:8080";

const nextConfig: NextConfig = {
  output: "standalone",
  env: {
    NEXT_PUBLIC_APP_VERSION: version,
    NEXT_PUBLIC_BUILD_REVISION: buildRevision(),
  },
  allowedDevOrigins: ["115.29.235.41"],
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${apiUpstream}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
