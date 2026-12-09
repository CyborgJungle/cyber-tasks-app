import type { NextConfig } from "next";

// Baked into the client bundle so an open tab can tell when a newer version is deployed.
const buildId = process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.VERCEL_DEPLOYMENT_ID ?? "dev";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite"],
  env: { NEXT_PUBLIC_BUILD_ID: buildId },
};

export default nextConfig;
