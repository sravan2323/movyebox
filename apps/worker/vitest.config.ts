import { defineConfig } from "vitest/config";

const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgres://movyebox:movyebox@localhost:5432/movyebox_test";

export default defineConfig({
  test: {
    globalSetup: ["./test/global-setup.ts"],
    env: { DATABASE_URL: TEST_DB, EMBEDDINGS: "off", AI_PROVIDER: "offline" },
    fileParallelism: false,
  },
});
