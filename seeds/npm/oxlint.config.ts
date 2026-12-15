import base from "./src/oxlint/base.ts";
import { defineConfig } from "oxlint";

export default defineConfig({
  extends: [base],
  ignorePatterns: ["dist/**"],
  options: { typeAware: true },
  overrides: [
    {
      files: ["src/oxfmt/*.ts", "src/oxlint/*.ts"],
      rules: { "eslint/sort-keys": "off", "import/no-default-export": "off" },
    },
  ],
  rules: {
    "import/no-nodejs-modules": "off",
    "vitest/padding-around-all": "off",
    "vitest/padding-around-expect-groups": "off",
  },
});
