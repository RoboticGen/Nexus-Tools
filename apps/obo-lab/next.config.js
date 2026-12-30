/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@nexus-tools/auth", "@nexus-tools/design-system", "@nexus-tools/esp32-uploader", "@nexus-tools/monaco-editor", "@nexus-tools/projects"],
  // The MicroPython worker sleeps and reads pins on memory shared with the page
  // (SharedArrayBuffer), which browsers allow only on cross-origin isolated pages.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
        ],
      },
      {
        source: "/:folder(models|brand)/:path*",
        headers: [{ key: "Cache-Control", value: "public, max-age=3600, stale-while-revalidate=86400" }],
      },
    ];
  },
  // `dev`/`build` pass `--webpack` like the sibling apps: Turbopack ignores this hook.
  webpack: (config, { webpack }) => {
    // Obo is drawn from his picture's text, so Next.js mustn't treat that .svg as an image.
    config.module.rules.find((rule) => rule.loader === "next-image-loader").resourceQuery.not.push(/^\?raw$/);
    config.module.rules.push(
      { test: /esptool-js[\\/]lib[\\/]esploader\.js$/, parser: { dynamicImportMode: "eager" } }, // as in the sibling apps
      { resourceQuery: /^\?raw$/, type: "asset/source" }, // a file's text, e.g. the simulator's Python modules
      { resourceQuery: /^\?url$/, type: "asset/resource" } // a file's address, e.g. MicroPython's .wasm
    );
    // MicroPython's loader imports Node's own modules on its Node code path; browsers never reach it.
    config.plugins.push(new webpack.IgnorePlugin({ resourceRegExp: /^(node:|(fs|crypto|path|url|module)$)/, contextRegExp: /micropython/ }));
    // That loader waits for its files at its top level, which every browser with SharedArrayBuffer can do.
    config.output.environment = { ...config.output.environment, asyncFunction: true };
    return config;
  },
  async rewrites() {
    return [{ source: "/firmware/:path*", destination: "https://micropython.org/:path*" }];
  },
};

module.exports = nextConfig;
