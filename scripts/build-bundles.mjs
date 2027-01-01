import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import * as esbuild from "esbuild";

const ROOT = path.resolve(import.meta.dirname, "..");
const SRC_SERVER = path.join(ROOT, "src", "server");
const SRC_CLIENT = path.join(ROOT, "src", "client");
const PKG_ROOT = path.join(ROOT, "plugin", "package");
const LIB_DIR = path.join(PKG_ROOT, "lib");

const rootPkg = JSON.parse(
  fs.readFileSync(path.join(ROOT, "package.json"), "utf8"),
);
const VERSION = rootPkg.version;
assert.ok(VERSION, "Root package.json must define version");

fs.mkdirSync(LIB_DIR, { recursive: true });

// 1. Keep plugin/package/package.json and source version constants synchronized with root package.json.
const pluginPkgPath = path.join(PKG_ROOT, "package.json");
const pluginPkg = JSON.parse(fs.readFileSync(pluginPkgPath, "utf8"));
if (pluginPkg.version !== VERSION) {
  pluginPkg.version = VERSION;
  fs.writeFileSync(
    pluginPkgPath,
    JSON.stringify(pluginPkg, null, 2) + "\n",
    "utf8",
  );
}
for (const [relPath, regex, replacement] of [
  [
    path.join(SRC_CLIENT, "ui-primitives.js"),
    /var Ee = "[^"]+";/,
    `var Ee = "${VERSION}";`,
  ],
  [
    path.join(SRC_SERVER, "harness-protocol.mjs"),
    /var a0 = "[^"]+";/,
    `var a0 = "${VERSION}";`,
  ],
  [
    path.join(SRC_SERVER, "weixin-channel.mjs"),
    /bot_agent: "DeepSeekHarness\/[^"]+"/,
    `bot_agent: "DeepSeekHarness/${VERSION}"`,
  ],
]) {
  const srcText = fs.readFileSync(relPath, "utf8");
  assert.match(srcText, regex, `Missing version anchor in ${relPath}`);
  const nextText = srcText.replace(regex, replacement);
  if (nextText !== srcText) fs.writeFileSync(relPath, nextText, "utf8");
}

// 1b. Verify no undeclared bare function calls across src/.
execFileSync(process.execPath, [path.join(ROOT, "scripts", "check-undef.mjs")], {
  stdio: "inherit",
});

// 2. Compile modular server sources into single runtime bundle (keep identifier names & shared feature modules external).
const serverOut = path.join(LIB_DIR, "index.js");
await esbuild.build({
  entryPoints: [path.join(SRC_SERVER, "index.js")],
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node22",
  packages: "external",
  external: [
    "./v331-features.mjs",
    "./v335-desktop-notify.mjs",
    "./v340-features.mjs",
    "./shared-workspace.mjs",
    "./shared-utils.mjs",
  ],
  minifyWhitespace: true,
  minifySyntax: true,
  minifyIdentifiers: false,
  charset: "utf8",
  legalComments: "none",
  outfile: serverOut,
});

// 3. Copy standalone server helper modules & reconciliation worker.
const SERVER_COPY_FILES = [
  "v331-features.mjs",
  "v335-desktop-notify.mjs",
  "v340-features.mjs",
  "shared-workspace.mjs",
  "shared-utils.mjs",
  "delivery-reconcile-worker.py",
];
for (const fileName of SERVER_COPY_FILES) {
  const srcPath = path.join(SRC_SERVER, fileName);
  assert.ok(fs.existsSync(srcPath), `Missing server source file: ${srcPath}`);
  fs.copyFileSync(srcPath, path.join(LIB_DIR, fileName));
}

// 4. Bundle browser settings/sidebar UI inside DSH's ModuleLoader envelope.
const clientOut = path.join(LIB_DIR, "client.js");
await esbuild.build({
  entryPoints: [path.join(SRC_CLIENT, "entry.js")],
  bundle: true,
  format: "cjs",
  platform: "browser",
  target: "es2022",
  minify: true,
  external: ["react"],
  charset: "utf8",
  legalComments: "none",
  banner: {
    js: 'window.__ModuleLoader__.load({\n  id: "@shuangjin/dsh-weixin",\n  factory: (require) => {\n    var module = { exports: {} };\n    var exports = module.exports;\n',
  },
  footer: {
    js: "\n    return module.exports;\n  }\n});\n",
  },
  outfile: clientOut,
});

// 5. Verify generated JS files parse cleanly under current Node.
for (const target of [
  serverOut,
  clientOut,
  ...SERVER_COPY_FILES.filter((f) => f.endsWith(".mjs")).map((f) =>
    path.join(LIB_DIR, f),
  ),
]) {
  execFileSync(process.execPath, ["--check", target]);
}

const serverBytes = fs.statSync(serverOut).size;
const clientBytes = fs.statSync(clientOut).size;
console.log(
  `[build-bundles] v${VERSION} ready -> lib/index.js (${serverBytes.toLocaleString("en-US")} bytes), lib/client.js (${clientBytes.toLocaleString("en-US")} bytes)`,
);
