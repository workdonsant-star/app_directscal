import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["auth.ts", "src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [{
          group: ["lucide-react"],
          importNamePattern: "^(Lucide)?(Pen|PenLine|Pencil|PencilLine|Edit2|Edit3)(Icon)?$",
          message: "Use SquarePen para editar e TextInitial para Copywriting no Symbach.",
        }],
      }],
      "no-restricted-syntax": ["error", {
        selector: "CallExpression[callee.object.name='console'][callee.property.name=/^(error|warn|info|debug|log|trace|dir|table)$/]:not([arguments.length=1][arguments.0.type='Literal'])",
        message: "Registre apenas uma mensagem fixa da operação, sem dados ou exceções.",
      }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".claude/worktrees/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "gradient-transfer/**/*.js",
    "public/**/*.js",
  ]),
]);

export default eslintConfig;
