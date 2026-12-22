// Resolve the parser against its supported TypeScript 6 API in this workspace.
// The app and its type checks use the root TypeScript 7 compiler.
import tseslint from "typescript-eslint";

export default {
  files: ["**/*.{ts,tsx}"],
  extends: tseslint.configs.recommended,
};
