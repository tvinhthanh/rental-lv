import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,

  {
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      // Rule mới của React Compiler: ~60 trang tải dữ liệu bằng "useEffect -> setState".
      // Code vẫn chạy đúng; để cảnh báo cho tới khi chuyển dần sang cách tải dữ liệu khác.
      "react-hooks/set-state-in-effect": "warn",
    },
  },

  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);

export default eslintConfig;
