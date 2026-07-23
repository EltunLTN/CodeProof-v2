import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const command = process.argv[2] || "dev";
const executable = resolve(
  "node_modules",
  ".bin",
  process.platform === "win32" ? "vinext.cmd" : "vinext",
);
const result = spawnSync(executable, [command], {
  stdio: "inherit",
  env: { ...process.env, WRANGLER_LOG_PATH: ".wrangler/wrangler.log" },
  shell: process.platform === "win32",
});
process.exit(result.status ?? 1);
