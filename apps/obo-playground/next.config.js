/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Development only: Next.js blocks its dev scripts and live reload on any host but localhost.
  // Lets a phone or tablet open the dev server through a Cloudflare quick tunnel (https://*.trycloudflare.com).
  allowedDevOrigins: ["*.trycloudflare.com"],
  transpilePackages: [
    "@nexus-tools/auth",
    "@nexus-tools/blockly-python-generator",
    "@nexus-tools/design-system",
    "@nexus-tools/esp32-uploader",
    "@nexus-tools/monaco-editor",
    "@nexus-tools/projects",
    "@nexus-tools/pyodide-executor",
  ],
  // Python's time.sleep() and sensor reads wait on memory shared between workers
  // (SharedArrayBuffer), which browsers allow only on cross-origin isolated pages. With these
  // headers the page can load only same-origin resources, or ones that opt in with CORP/CORS:
  // Pyodide is served from /pyodide for that reason.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
        ],
      },
    ];
  },
  // `dev`/`build` pass `--webpack` like the sibling apps: Turbopack ignores this hook.
  webpack: (config, { isServer }) => {
    // @mujoco/mujoco only imports Node's `module` on its Node code path; browsers never reach it.
    if (!isServer) config.resolve.fallback = { ...config.resolve.fallback, module: false };
    config.module.rules.push({
      test: /esptool-js[\\/]lib[\\/]esploader\.js$/,
      parser: { dynamicImportMode: "eager" },
    });
    return config;
  },

  async rewrites() {
    return [{ source: "/firmware/:path*", destination: "https://micropython.org/:path*" }];
  },
};

module.exports = nextConfig;
