import { readFileSync, readdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

const directory = process.env.SYMBACH_DEMO_DIR;
if (!directory) throw new Error("Defina SYMBACH_DEMO_DIR com o caminho da demo já compilada.");
const cwd = realpathSync(directory);
const manifest = JSON.parse(readFileSync(join(cwd, "demo-manifest.json"), "utf8"));
const build = readFileSync(join(cwd, ".next/BUILD_ID"), "utf8").trim();
if (!build || !manifest.sourceCommit || manifest.dirty !== false ||
    readdirSync(cwd).some(file => /^\.env($|\.)/.test(file)))
  throw new Error("Use o pacote de demo gerado de uma revisão limpa sem arquivos de ambiente.");

const baseURL = "http://127.0.0.1:39471";
export default defineConfig({
  testDir: ".",
  testMatch: /\/(demo-(asset-selection|copy-revision|creative-review|costs|files|task-selection)|theme-system|project-routines)\.spec\.ts$/,
  workers: 1,
  expect: { timeout: 15000 },
  metadata: { sourceCommit: manifest.sourceCommit, build },
  projects: [{ name: "demo-distribution", use: { baseURL, browserName: "chromium" } }],
  webServer: {
    cwd,
    command: "node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 39471",
    env: { NEXT_TELEMETRY_DISABLED: "1" },
    url: baseURL + "/demo",
    reuseExistingServer: false,
  },
});
