import type { NextConfig } from "next";
const config: NextConfig = {
  images: { unoptimized: true },
  outputFileTracingIncludes: {
    "/api/treasury-snapshot": ["./data/treasury-snapshot.json"],
    "/api/treasury-history": ["./data/legacy-history.json"],
  },
};
export default config;
