import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import hooks from "eslint-plugin-react-hooks";
import globals from "globals";
import typescript from "./tools/lint/typescript.mjs";

export default defineConfig(
  globalIgnores([
    ".cache/**",
    "coverage/**",
    "dist/**",
    "performance/**",
    "playwright-report/**",
    "public/**",
    "samples/**",
    "test-results/**",
  ]),
  js.configs.recommended,
  {
    files: ["**/*.mjs"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  typescript,
  {
    files: ["**/*.{ts,tsx,js,jsx}"],
    plugins: { "react-hooks": hooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
    },
  },
);
