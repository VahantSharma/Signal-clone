import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Ignore all generated build output.
  //
  // ".next/**" covers the standard Next.js build directory.
  //
  // "C*/**" covers a malformed Windows-style nested directory that exists in
  // this Linux environment: a previous Windows dev session wrote a ".next" tree
  // into a subdirectory whose literal name is
  // "C:\Users\Vahant\Desktop\Signal Clone 2\frontend" (backslashes are part of
  // the directory name on Linux). ESLint's glob engine cannot match backslash
  // characters in directory names directly, but "C*/**" matches all paths whose
  // first path segment starts with "C" — which only applies to this artefact
  // directory; no source file under src/ has a path segment beginning with "C".
  // This does NOT suppress errors from any file under src/.
  globalIgnores([
    ".next/**",
    "C*/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
