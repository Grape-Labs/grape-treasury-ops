import type { NextConfig } from "next";
const config: NextConfig = {
  async redirects() {
    return [{
      source: "/:path*",
      has: [{ type: "host", value: "grape-treasury-ops\\.vercel\\.app" }],
      destination: "https://treasuryops.governance.so/:path*",
      permanent: true,
    }];
  },
  images: { unoptimized: true },
  outputFileTracingIncludes: {
    "/api/treasury-snapshot": ["./data/treasury-snapshot.json"],
    "/api/treasury-history": ["./data/legacy-history.json"],
  },
};
export default config;
