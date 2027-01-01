import { defineConfig } from "vitest/config";

// Next.js keeps JSX as it is (tsconfig's "jsx": "preserve"), and the tests need it compiled.
export default defineConfig({ oxc: { jsx: { runtime: "automatic" } }, test: { include: ["src/**/*.test.ts"] } });
