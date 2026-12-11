/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: [
    "@nexus-tools/auth",
    "@nexus-tools/blockly-python-generator",
    "@nexus-tools/design-system",
    "@nexus-tools/esp32-uploader",
    "@nexus-tools/monaco-editor",
    "@nexus-tools/skulpt-executor",
  ],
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
