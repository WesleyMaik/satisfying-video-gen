import { spawnSync } from "node:child_process";

// Telemetry is opted out here because `VAR=1 cmd` prefixes do not work in the Windows npm shell.
const result = spawnSync("npx", ["turbo", ...process.argv.slice(2)], {
  stdio: "inherit",
  shell: true,
  env: { ...process.env, TURBO_TELEMETRY_DISABLED: "1", DO_NOT_TRACK: "1" },
});
process.exit(result.status ?? 1);
