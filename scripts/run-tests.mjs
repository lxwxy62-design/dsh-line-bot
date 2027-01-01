import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const TESTS_DIR = path.join(ROOT, "tests");
const BUILD_DIR = path.join(ROOT, "build");

const pkg = JSON.parse(
  fs.readFileSync(path.join(ROOT, "package.json"), "utf8"),
);
const version = pkg.version;

const distDir = path.resolve(process.env.DSH_LINEBOT_DIST_DIR || BUILD_DIR);
const setup = path.join(distDir, `DSH-Line-Bot-${version}-Setup.exe`);
if (!fs.statSync(setup, { throwIfNoEntry: false })?.isFile()) {
  console.error(`[run-tests] 缺少 ${setup}，请先构建或指定 DSH_LINEBOT_DIST_DIR。`);
  process.exit(1);
}

const testFiles = fs
  .readdirSync(TESTS_DIR)
  .filter((name) => name.endsWith(".test.mjs"))
  .sort()
  .map((name) => path.join(TESTS_DIR, name));

const runTmp = path.join(os.tmpdir(), "dsh-lb-run-" + randomUUID());
const env = {
  ...process.env,
  DSH_LINEBOT_DIST_DIR: distDir,
  DSH_LINEBOT_SETUP_EXE: setup,
  TMP: runTmp,
  TEMP: runTmp,
  TMPDIR: runTmp,
};

console.log(
  `[run-tests] v${version} | dist=${distDir} | files=${testFiles.length}`,
);
let result;
fs.mkdirSync(runTmp);
try {
  result = spawnSync(
    process.execPath,
    ["--test", "--test-concurrency=1", "--test-reporter=spec", ...testFiles],
    {
      cwd: ROOT,
      stdio: "inherit",
      env,
      timeout: 480_000,
    },
  );
} finally {
  fs.rmSync(runTmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
}

if (result?.error) {
  console.error(`[run-tests] failed: ${result.error.message}`);
}
process.exit(result?.status ?? 1);
