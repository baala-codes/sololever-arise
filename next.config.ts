import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // The dev server blocks its own client/HMR assets when the page is opened from a
  // host it does not know about (container IP, LAN address behind a docker port map).
  // That leaves server-rendered HTML with zero interactivity — dead buttons, no
  // hydration. This is a single-user local app, so allow the machine's own IPs.
  allowedDevOrigins: ["*.*.*.*", "*.local", "*.localhost"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
