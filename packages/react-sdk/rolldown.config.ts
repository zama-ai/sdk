import { defineConfig } from "rolldown";
import { dts } from "rolldown-plugin-dts";

export default defineConfig({
  input: {
    index: "src/index.ts",
    "wagmi/index": "src/wagmi/index.ts",
    "vaults/index": "src/vaults/index.ts",
    "staking/index": "src/staking/index.ts",
  },
  output: {
    dir: "dist",
    format: "esm",
    // Hooks that vaults and staking share go under `vaults/`, so their size counts there.
    chunkFileNames: ({ moduleIds }) =>
      moduleIds.every((id) => id.replaceAll("\\", "/").includes("/react-sdk/src/vaults/"))
        ? "vaults/[name]-[hash].js"
        : "[name]-[hash].js",
    sourcemap: true,
    minify: true,
    banner: '"use client";',
  },
  external: [
    /^react/,
    /^@tanstack/,
    /^wagmi/,
    /^@wagmi/,
    /^@zama-fhe/,
    /^viem/,
    /^@noble/,
    /^@scure/,
  ],
  resolve: { tsconfigFilename: "tsconfig.build.json" },
  treeshake: true,
  plugins: [dts({ tsconfig: "tsconfig.build.json" })],
});
