/**
 * SQLite schema initializer, atomic state IO & v1->v2 migration helpers
 */
import { createHash, randomUUID } from "node:crypto";
import {
  lstat as N3,
  open as Y3,
  readFile as R8,
  rename as _3,
  unlink as q1,
} from "node:fs/promises";
import { basename as X3, dirname as p2, join as G3 } from "node:path";
import { withTimeout as u } from "./shared-utils.mjs";
import { L0, S, f, v0, w, y } from "./storage-codec.mjs";

var U3 = 8388608,
  u2 = 268435456,
  f8 = 30000,
  x8 = 30000,
  d$ = "dsh-channel-sqlite-v1",
  M$ = ($) => createHash("sha256").update($).digest("hex"),
  k8 = () => ({ version: 1, bindings: {}, seen: {}, records: {} }),
  J3 = ($) =>
    $?.code === "ERR_SQLITE_ERROR"
      ? Object.assign(S("store-io-failed"), { cause: $ })
      : $;
function l$($) {
  if (!Array.isArray($) || $.some((J) => !w(J))) throw S("invalid-identity");
  return M$(JSON.stringify($));
}
async function P1($, J) {
  try {
    let Z = await N3($);
    if (!Z.isFile() || Z.isSymbolicLink() || Z.size > J)
      throw S("store-invalid");
    let N = await R8($);
    if (N.length > J) throw S("store-invalid");
    return N;
  } catch (Z) {
    if (Z.code === "ENOENT") return null;
    throw Z;
  }
}
function V3($) {
  try {
    return JSON.parse($.toString("utf8"));
  } catch {
    throw S("store-invalid");
  }
}
async function s($, J = U3) {
  let Z = await P1($, J);
  return Z === null ? null : V3(Z);
}
async function B0($, J, Z = U3) {
  let N, Y;
  try {
    Y = JSON.stringify(J, null, 2);
  } catch {
    throw S("document-invalid");
  }
  if (typeof Y !== "string") throw S("document-invalid");
  if (
    ((N = Buffer.from(
      `${Y}
`,
      "utf8",
    )),
    N.length > Z)
  )
    throw S("document-too-large");
  let _ = `${$}.${randomUUID()}.tmp`;
  try {
    let X = await Y3(_, "wx", 384);
    try {
      (await X.writeFile(N), await X.sync());
    } finally {
      await X.close();
    }
    await _3(_, $);
  } finally {
    await q1(_).catch((X) => {
      if (X.code !== "ENOENT") throw X;
    });
  }
}
function Z3($, J = "store-invalid") {
  if (
    !L0($) ||
    $.version !== 1 ||
    !["bindings", "seen", "records"].every((Z) => L0($[Z]))
  )
    throw S(J);
  return $;
}
async function Q3($) {
  try {
    let J = await N3($);
    if (!J.isFile() || J.isSymbolicLink()) throw S("store-invalid");
    return !0;
  } catch (J) {
    if (J.code === "ENOENT") return !1;
    throw J;
  }
}
async function b8($, J) {
  let Z = `${X3($)}.pre-sqlite-${randomUUID()}.bak`,
    N = G3(p2($), Z),
    Y = !1;
  try {
    let _ = await Y3(N, "wx", 384);
    Y = !0;
    try {
      (await _.writeFile(J), await _.sync());
    } finally {
      await _.close();
    }
    let X = await P1(N, u2);
    if (!X || M$(X) !== M$(J)) throw S("store-backup-invalid");
    return Z;
  } catch (_) {
    if (Y) await q1(N).catch(() => {});
    throw _;
  }
}
function w8($) {
  $.exec(`
    PRAGMA journal_mode=DELETE;
    PRAGMA synchronous=EXTRA;
    PRAGMA temp_store=MEMORY;
    PRAGMA cache_size=-8000;
    PRAGMA busy_timeout=5000;
    PRAGMA foreign_keys=ON;
    CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
    CREATE TABLE bindings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
    CREATE TABLE seen (sequence INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE, value TEXT NOT NULL, status TEXT NOT NULL) STRICT;
    CREATE INDEX seen_status ON seen (status);
    CREATE TABLE records (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
  `);
}
function L3($) {
  let J = (Z) =>
    Object.fromEntries(
      $.prepare(`SELECT key, value FROM ${Z} ORDER BY rowid`)
        .all()
        .map((N) => [N.key, f(N.value)]),
    );
  return {
    version: 1,
    bindings: J("bindings"),
    seen: J("seen"),
    records: J("records"),
  };
}
function m2($) {
  try {
    if ($.prepare("PRAGMA quick_check").get()?.quick_check !== "ok")
      throw S("store-invalid");
    let Z = Object.fromEntries(
      $.prepare("SELECT key, value FROM metadata")
        .all()
        .map((N) => [N.key, N.value]),
    );
    if (
      Z.format !== d$ ||
      !/^[0-9a-f-]{36}$/u.test(Z.databaseId ?? "") ||
      !["0", "1"].includes(Z.sourcePresent) ||
      (Z.sourcePresent === "1" && !/^[0-9a-f]{64}$/u.test(Z.sourceHash ?? ""))
    )
      throw S("store-invalid");
    for (let N of ["bindings", "seen", "records"])
      $.prepare(`SELECT count(*) AS count FROM ${N}`).get();
    return Z;
  } catch (J) {
    if (J?.code === "store-invalid") throw J;
    throw S("store-invalid");
  }
}
function H3($, J) {
  let Z = $.prepare("INSERT INTO bindings (key, value) VALUES (?, ?)"),
    N = $.prepare("INSERT INTO seen (key, value, status) VALUES (?, ?, ?)"),
    Y = $.prepare("INSERT INTO records (key, value) VALUES (?, ?)");
  for (let [_, X] of Object.entries(J.bindings)) {
    if (!w(_)) throw S("migration-invalid");
    Z.run(_, y(X));
  }
  for (let [_, X] of Object.entries(J.seen)) {
    if (!w(_)) throw S("migration-invalid");
    N.run(_, y(X), typeof X?.status === "string" ? X.status : "");
  }
  for (let [_, X] of Object.entries(J.records)) {
    if (!v0(_)) throw S("migration-invalid");
    Y.run(_, y(X));
  }
}
function I8($, J) {
  return ["bindings", "seen", "records"].every(
    (Z) => JSON.stringify($[Z]) === JSON.stringify(J[Z]),
  );
}
async function y8($, J, Z, N, Y) {
  let _ = `${J}.${randomUUID()}.tmp`,
    X = {
      format: d$,
      databaseId: randomUUID(),
      sourcePresent: N ? "1" : "0",
      sourceHash: N ? M$(N) : "",
      backup: "",
    };
  if (N) X.backup = await b8(J.slice(0, -8), N);
  let G;
  try {
    (Y.verify(), (G = new $(_)), w8(G), G.exec("BEGIN IMMEDIATE"));
    try {
      let U = G.prepare("INSERT INTO metadata (key, value) VALUES (?, ?)");
      for (let [V, Q] of Object.entries(X)) U.run(V, Q);
      if ((H3(G, Z), !I8(L3(G), Z))) throw S("migration-verification-failed");
      (Y.verify(), G.exec("COMMIT"));
    } catch (U) {
      try {
        G.exec("ROLLBACK");
      } catch {}
      throw U;
    }
    if ((m2(G), G.close(), (G = null), Y.verify(), await Q3(J)))
      throw S("store-conflict");
    return (await _3(_, J), X);
  } finally {
    try {
      G?.close();
    } catch {}
    (await q1(_).catch((U) => {
      if (U.code !== "ENOENT") throw U;
    }),
      await q1(`${_}-journal`).catch((U) => {
        if (U.code !== "ENOENT") throw U;
      }));
  }
}
async function h8($, J, Z, N, Y) {
  let _ = {
    version: 2,
    format: d$,
    databaseId: N.databaseId,
    sourceHash: N.sourceHash,
  };
  if (Z?.version === 2) {
    if (
      Z.format !== d$ ||
      Z.databaseId !== N.databaseId ||
      Z.sourceHash !== N.sourceHash
    )
      throw S("store-migration-conflict");
    return;
  }
  if (N.sourcePresent === "1") {
    if (!J || M$(J) !== N.sourceHash) throw S("store-migration-conflict");
    if (!N.backup || X3(N.backup) !== N.backup) throw S("store-backup-invalid");
    let X = await P1(G3(p2($), N.backup), u2);
    if (!X || M$(X) !== N.sourceHash) throw S("store-backup-invalid");
  } else if (J !== null) throw S("store-migration-conflict");
  (Y.verify(), await B0($, _));
}

export {
  B0,
  H3,
  J3,
  L3,
  P1,
  Q3,
  V3,
  Z3,
  d$,
  f8,
  h8,
  k8,
  l$,
  m2,
  s,
  u2,
  x8,
  y8,
};
