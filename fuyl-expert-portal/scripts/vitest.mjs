// Runs Vitest from the true-cased project path. On Windows, starting from
// "d:\..." instead of "D:\..." loads two copies of Vitest and every suite
// fails with "Cannot read properties of undefined (reading 'config')".
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const cwd = realpathSync.native(path.resolve(import.meta.dirname, ".."));
const bin = createRequire(path.join(cwd, "package.json")).resolve("vitest/package.json").replace(/package\.json$/, "vitest.mjs");
const r = spawnSync(process.execPath, [bin, ...process.argv.slice(2)], { cwd, stdio: "inherit" });
process.exit(r.status ?? 1);
