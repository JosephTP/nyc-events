import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const nextConfig: NextConfig = {
  // Pin the workspace root to this directory so Next.js doesn't pick up the
  // parent welding-jobs lockfile when this project is scaffolded as a sibling
  // subdirectory. Once moved out to its own repo, this is harmless.
  outputFileTracingRoot: __dirname,
  images: {
    remotePatterns: [
      // Wildcard hostnames for image hotlinking from event sources. Add new
      // patterns as additional source connectors are wired up.
      { protocol: "https", hostname: "**.ticketm.net" },
      { protocol: "https", hostname: "**.tmol.co" },
      { protocol: "https", hostname: "**.seatgeek.com" },
      { protocol: "https", hostname: "**.bandsintown.com" },
      { protocol: "https", hostname: "**.eventbrite.com" },
      { protocol: "https", hostname: "**.evbuc.com" },
      { protocol: "https", hostname: "**.metmuseum.org" },
      { protocol: "https", hostname: "**.moma.org" },
      { protocol: "https", hostname: "**.whitney.org" },
      { protocol: "https", hostname: "**.brooklynmuseum.org" },
      { protocol: "https", hostname: "**.lincolncenter.org" },
      { protocol: "https", hostname: "**.bam.org" },
      { protocol: "https", hostname: "**.websterhall.com" },
      { protocol: "https", hostname: "**.boweryballroom.com" },
      { protocol: "https", hostname: "**.cloudfront.net" },
      { protocol: "https", hostname: "**.amazonaws.com" },
    ],
  },
};

export default nextConfig;
