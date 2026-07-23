import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const command = process.argv[2] || "dev";
const executable = resolve("node_modules", "vinext", "dist", "cli.js");
const result = spawnSync(process.execPath, [executable, command], {
  stdio: "inherit",
  env: { ...process.env, WRANGLER_LOG_PATH: ".wrangler/wrangler.log" },
});
process.exit(result.status ?? 1);
