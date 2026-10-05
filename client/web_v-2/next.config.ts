import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // No Cloudflare Images binding (would require Workers Paid) — serve the
  // marketing images as-is instead of paying for on-the-fly optimization.
  images: {
    unoptimized: true,
  },
};

export default nextConfig;

import('@opennextjs/cloudflare').then(m => m.initOpenNextCloudflareForDev());
