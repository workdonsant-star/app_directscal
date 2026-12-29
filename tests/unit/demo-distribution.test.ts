import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { localDemoServices } from "@/app/demo/[[...path]]/local-services";

afterEach(() => { vi.unstubAllEnvs(); });

it("restringe as opções locais ao desenvolvimento do app completo", () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("META_APP_ID", "fixture");
  vi.stubEnv("META_APP_SECRET", "fixture");
  vi.stubEnv("GROQ_API_KEY", "fixture");
  const origin = "http://localhost:3000";
  vi.stubEnv("PUBLIC_APP_URL", origin);
  expect(localDemoServices()).toEqual({ localOrigin: origin, recordingEnabled: true });
  vi.stubEnv("PUBLIC_APP_URL", "https://example.invalid");
  expect(localDemoServices().localOrigin).toBeUndefined();
  vi.stubEnv("PUBLIC_APP_URL", origin);
  vi.stubEnv("NODE_ENV", "production");
  expect(localDemoServices()).toEqual({ localOrigin: undefined, recordingEnabled: false });
});

it("gera a apresentação sem serviços de desenvolvimento ou rotas operacionais", () => {
  const temp = mkdtempSync(join(tmpdir(), "symbach-distribution-"));
  const output = join(temp, "demo");
  try {
    execFileSync(process.execPath, ["scripts/demo/prepare.mjs", output]);
    const paths = readdirSync(join(output, "src"), { recursive: true, encoding: "utf8" });
    expect(paths.filter(path => /\/(route\.ts|page\.tsx)$/.test(path)).sort()).toEqual([
      "app/demo/[[...path]]/page.tsx",
      "app/demo/action-points/download/route.ts",
      "app/demo/ativos/download/[id]/route.ts",
      "app/demo/relatorio/download/route.ts",
      "app/page.tsx",
    ]);
    expect(existsSync(join(output, "src/app/api"))).toBe(false);
    expect(paths).toContain("components/conversation-controls.tsx");
    expect(paths).not.toContain("components/operations/project-conversation.tsx");
    for (const path of paths.filter(p => /\.tsx?$/.test(p))) {
      const source = readFileSync(join(output, "src", path), "utf8");
      expect(source, path).not.toMatch(/process\.env\.(?!NODE_ENV\b)|\/api\/internal\/demo-task-followup/);
      expect(source, path).not.toContain("/api/operations/agents/conversations");
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}, 30000);
