/// <reference types="vite/client" />

export const modules = import.meta.glob([
  "./*.ts",
  "./_generated/*.js",
  "!./*.test.ts",
  "!./auth.config.ts",
  "!./convex.config.ts",
  "!./schema.ts",
  "!./test.setup.ts",
]);
