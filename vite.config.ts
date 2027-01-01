import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// >>> VITE AND VITEST CONFIG
export default defineConfig({
  plugins: [react(), tailwindcss()],
  test: {
    environment: "node",
    include: [
      "src/**/__tests__/**/*.test.ts",
      "scripts/**/__tests__/**/*.test.ts",
      "adapters/**/__tests__/**/*.test.ts",
    ],
    coverage: {
      provider: "v8",
      include: [
        "src/engine/**/*.ts",
        "src/room-core/**/*.ts",
        "src/protocol/**/*.ts",
        "src/adapters/local/**/*.ts",
        "src/adapters/host/**/*.ts",
        "src/schemas/**/*.ts",
        "src/lib/**/*.ts",
      ],
      exclude: [
        "**/__tests__/**",
        "src/engine/types.ts",
        "src/room-core/types.ts",
      ],
      thresholds: {
        "src/engine/**": {
          lines: 90,
        },
        "src/room-core/**": {
          lines: 90,
        },
        "src/adapters/host/**": {
          lines: 90,
        },
      },
    },
  },
});
