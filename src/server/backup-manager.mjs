/**
 * Versioned integrity-checked state backup manager (M4).
 * Note: Backups are NOT encrypted; WeChat context tokens are redacted on export.
 */
import { createHash, randomUUID } from "node:crypto";
import { constants as ZZ, createReadStream as NZ } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  mkdir as _Z,
  lstat as Z2,
  open as F4,
  readdir as GZ,
  rename as N9,
  unlink as Q$,
  copyFile as YZ,
} from "node:fs/promises";
import { join as Z1 } from "node:path";
import { f0 } from "./media-artifacts.mjs";
import { withTimeout as u } from "./shared-utils.mjs";
import { B0, s } from "./session-storage.mjs";
var e = ($) => Object.assign(Error($), { code: $ }),
  E4 = ($) =>
    typeof $ === "string" &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/u.test(
      $,
    ),
  stripContextTokenFields = (value, stripToken = false) => {
    if (!value || typeof value !== "object") return { changed: false, value };
    if (Array.isArray(value)) {
      let changed = false;
      const next = value.map((item) => {
        const res = stripContextTokenFields(item, stripToken);
        if (res.changed) changed = true;
        return res.value;
      });
      return { changed, value: next };
    }
    let changed = false;
    const next = {};
    for (const [k, v] of Object.entries(value)) {
      if (
        k === "contextToken" ||
        k === "context_token" ||
        (stripToken && k === "token")
      ) {
        changed = true;
        continue;
      }
      const res = stripContextTokenFields(v, stripToken);
      if (res.changed) changed = true;
      next[k] = res.value;
    }
    return { changed, value: next };
  },
  redactWeixinTokensInCopy = (tempPath) => {
    const db = new DatabaseSync(tempPath);
    try {
      db.exec("PRAGMA secure_delete=ON;");
      db.exec("BEGIN IMMEDIATE");
      db.prepare(
        "DELETE FROM records WHERE key LIKE 'weixin-context:%' OR key LIKE 'weixin-target-context:%'",
      ).run();
      const candidates = db
        .prepare(
          "SELECT key, value FROM records WHERE key LIKE 'weixin-encounter:%' OR value LIKE '%contextToken%' OR value LIKE '%context_token%'",
        )
        .all();
      const updateStmt = db.prepare("UPDATE records SET value=? WHERE key=?");
      const deleteStmt = db.prepare("DELETE FROM records WHERE key=?");
      for (const row of candidates) {
        let parsed;
        try {
          parsed = JSON.parse(row.value);
        } catch {
          deleteStmt.run(row.key);
          continue;
        }
        const stripToken =
          typeof row.key === "string" &&
          row.key.startsWith("weixin-encounter:");
        const res = stripContextTokenFields(parsed, stripToken);
        if (res.changed) updateStmt.run(JSON.stringify(res.value), row.key);
      }
      db.exec("COMMIT");
      db.exec("VACUUM;");
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch {}
      throw err;
    } finally {
      try {
        db.close();
      } catch {}
    }
  },
  Y2 = ($) =>
    typeof $ === "string" &&
    $.trim() &&
    $.isWellFormed() &&
    !/[\x00-\x1f]/u.test($)
      ? $.trim().slice(0, 80)
      : null,
  _2 = ($) =>
    new Promise((J, Z) => {
      let N = createHash("sha256"),
        Y = NZ($);
      (Y.on("data", (_) => N.update(_)),
        Y.once("error", Z),
        Y.once("end", () => J(N.digest("hex"))));
    });
class M4 {
  #$;
  #J;
  #N;
  #Z;
  #_ = null;
  #Q = Promise.resolve();
  #Y = null;
  #H = !1;
  #z = null;
  #L = new Map();
  #verified = new Map();
  constructor({ root: $, store: J, secure: Z, now: N = Date.now }) {
    if (!$ || !J || typeof Z !== "function")
      throw TypeError("Backup dependencies required");
    ((this.#$ = $), (this.#J = J), (this.#N = Z), (this.#Z = N));
  }
  status() {
    return { error: this.#z };
  }
  #X($) {
    if (this.#H) return Promise.reject(e("backup-closed"));
    let J = this.#Q.then($).catch((err) => {
      if (err?.code === "store-invalid") throw e("backup-invalid");
      throw err;
    });
    return ((this.#Q = J.catch(() => {})), J);
  }
  #U() {
    if (this.#_) return this.#_;
    let $ = (async () => {
      let J = !1;
      try {
        (await _Z(this.#$, { mode: 448 }), (J = !0));
      } catch (N) {
        if (N.code !== "EEXIST") throw N;
      }
      let Z = await Z2(this.#$);
      if (!Z.isDirectory() || Z.isSymbolicLink())
        throw e("backup-directory-invalid");
      await this.#N([this.#$], J, []);
    })().catch((J) => {
      throw ((this.#_ = null), J);
    });
    return ((this.#_ = $), $);
  }
  #V($) {
    if (!E4($)) throw e("backup-id-invalid");
    return {
      data: Z1(this.#$, `backup-${$}.sqlite3`),
      manifest: Z1(this.#$, `backup-${$}.json`),
    };
  }
  async #O() {
    await this.#U();
    let $ = (await GZ(this.#$)).filter((N) =>
      /^backup-[a-f0-9-]{36}\.json$/u.test(N),
    );
    if ($.length > 2000) throw e("backup-list-too-large");
    await this.#N([this.#$], false, []);
    const entries = [];
    for (const name of $) {
      const id = name.slice(7, -5);
      if (!E4(id)) continue;
      try {
        const { manifest: m } = await this.#G(id, true);
        if (
          !["automatic", "manual", "pre-restore"].includes(m.kind) ||
          !Number.isFinite(m.createdAt)
        )
          throw e("backup-manifest-invalid");
        entries.push({
          id,
          kind: m.kind,
          createdAt: m.createdAt,
          bytes: m.bytes,
          exportable: m.bytes <= 67108864,
          ...(Y2(m.note) ? { note: Y2(m.note) } : {}),
        });
      } catch (err) {
        const reason =
          err?.code === "ENOENT"
            ? "backup-file-missing"
            : err?.code === "store-invalid"
              ? "backup-manifest-invalid"
              : [
                    "backup-invalid",
                    "backup-checksum-mismatch",
                    "backup-manifest-invalid",
                    "backup-wrong-database",
                  ].includes(err?.code)
                ? err.code
                : "backup-file-unavailable";
        entries.push({
          id,
          kind: "damaged",
          invalid: true,
          reason,
          createdAt: 0,
          exportable: false,
        });
      }
    }
    return entries.sort((a, b) => b.createdAt - a.createdAt);
  }
  list() {
    return this.#X(async () => ({ items: await this.#O(), error: this.#z }));
  }
  async #G($, listing = false) {
    await this.#U();
    let J = this.#V($);
    for (const file of [J.manifest, J.data]) {
      const info = await Z2(file);
      if (!info.isFile() || info.isSymbolicLink()) throw e("backup-invalid");
    }
    await this.#N([this.#$], false, [J.data, J.manifest]);
    let Z;
    try {
      Z = await s(J.manifest, 16384);
    } catch {
      throw e("backup-manifest-invalid");
    }
    if (
      !Z ||
      Z.version !== 1 ||
      Z.id !== $ ||
      !/^[a-f0-9]{64}$/u.test(Z.sha256 ?? "") ||
      !Number.isSafeInteger(Z.bytes) ||
      Z.bytes < 1
    )
      throw e("backup-manifest-invalid");
    let N = await Z2(J.data);
    if (!N.isFile() || N.isSymbolicLink() || N.size !== Z.bytes)
      throw e("backup-invalid");
    const signature = [
      N.dev,
      N.ino,
      N.size,
      N.mtimeMs,
      N.ctimeMs,
      Z.sha256,
    ].join(":");
    // Only cache the listing. Every export, deletion, preview and restore re-verifies bytes.
    if (listing && this.#verified.get($) === signature)
      return { paths: J, manifest: Z };
    if ((await _2(J.data)) !== Z.sha256) throw e("backup-checksum-mismatch");
    try {
      this.#J.validateBackup(J.data);
    } catch (err) {
      if (err?.code === "backup-wrong-database") throw err;
      throw e("backup-invalid");
    }
    if (this.#verified.size >= 2000) this.#verified.clear();
    this.#verified.set($, signature);
    return { paths: J, manifest: Z };
  }
  async #K($, J) {
    (await this.#U(), await this.#N([this.#$], !1, []));
    let Z = Y2(J),
      N = randomUUID(),
      Y = this.#V(N),
      _ = Z1(this.#$, `.backup-${N}.tmp`);
    await (await F4(_, "wx", 384)).close();
    try {
      (await this.#J.backupTo(_),
        await this.#N([this.#$], !1, [_]),
        this.#J.validateBackup(_));
      let G = await Z2(_);
      if (
        !G.isFile() ||
        G.isSymbolicLink() ||
        G.size < 1 ||
        G.size > 2147483648
      )
        throw e("backup-invalid");
      let U = await _2(_),
        V = await F4(_, "r+");
      try {
        await V.sync();
      } finally {
        await V.close();
      }
      await N9(_, Y.data);
      let Q = this.#Z();
      return (
        await B0(
          Y.manifest,
          {
            version: 1,
            id: N,
            createdAt: Q,
            kind: $,
            sha256: U,
            bytes: G.size,
            ...(Z ? { note: Z } : {}),
          },
          16384,
        ),
        await this.#N([this.#$], !1, [Y.data, Y.manifest]),
        (this.#z = null),
        {
          id: N,
          createdAt: Q,
          kind: $,
          bytes: G.size,
          ...(Z ? { note: Z } : {}),
        }
      );
    } finally {
      await Q$(_).catch((G) => {
        if (G.code !== "ENOENT") throw G;
      });
    }
  }
  create({ note: $ } = {}) {
    return this.#X(() => this.#K("manual", $));
  }
  remove({ id: $, confirm: J, isolate = false } = {}) {
    return this.#X(async () => {
      if (J !== !0) throw e("confirmation-required");
      let Z = await this.#O();
      if (!Z.some((Y) => Y.id === $)) throw e("backup-invalid");
      const item = Z.find((a) => a.id === $);
      if (item.invalid) {
        if (!isolate) throw e("backup-invalid");
        const files = this.#V($);
        // Keep the original pair untouched except for an unlisted manifest name.
        const st = await Z2(files.manifest);
        if (!st.isFile() || st.isSymbolicLink()) throw e("backup-invalid");
        await this.#N([this.#$], false, [files.manifest]);
        await N9(files.manifest, files.manifest + ".isolated-" + randomUUID());
        for (const [key, value] of this.#L)
          if (value.id === $) this.#L.delete(key);
        return {
          isolated: true,
          items: Z.filter((a) => a.id !== $),
          error: this.#z,
        };
      }
      if (isolate) throw e("backup-preview-stale");
      if (Z.filter((a) => !a.invalid).length <= 1)
        throw e("backup-keep-latest");
      let { paths: N } = await this.#G($);
      for (let [Y, _] of this.#L) if (_.id === $) this.#L.delete(Y);
      return (
        await Q$(N.manifest),
        await Q$(N.data),
        { removed: !0, items: Z.filter((Y) => Y.id !== $), error: this.#z }
      );
    });
  }
  exportBackup({ id: $ } = {}) {
    return this.#X(async () => {
      let { paths: J, manifest: Z } = await this.#G($);
      if (Z.bytes > 67108864) throw e("backup-export-size");
      let bytes = 0,
        parts = [],
        carry = Buffer.alloc(0),
        tempExportPath = `${J.data}.export-${randomUUID()}.tmp`;
      try {
        await YZ(J.data, tempExportPath);
        redactWeixinTokensInCopy(tempExportPath);
        for await (const chunk of NZ(tempExportPath)) {
          bytes += chunk.length;
          if (bytes > 67108864) throw e("backup-export-size");
          const block = carry.length ? Buffer.concat([carry, chunk]) : chunk;
          const end = block.length - (block.length % 3);
          parts.push(block.toString("base64", 0, end));
          carry = block.subarray(end);
        }
        if (carry.length) parts.push(carry.toString("base64"));
      } finally {
        await Q$(tempExportPath).catch(() => {});
      }
      let Y = new Date((Z.createdAt || this.#Z()) + 28800000),
        _ = (G) => String(G).padStart(2, "0"),
        X = `${Y.getUTCFullYear()}${_(Y.getUTCMonth() + 1)}${_(Y.getUTCDate())}-${_(Y.getUTCHours())}${_(Y.getUTCMinutes())}${_(Y.getUTCSeconds())}`;
      return {
        id: $,
        filename: `消息通道备份-${X}.sqlite3`,
        bytes,
        base64: parts.join(""),
      };
    });
  }
  importBackup({ base64: $, note: J } = {}) {
    return this.#X(async () => {
      if (
        typeof $ !== "string" ||
        $.length < 16 ||
        $.length > 92274688 ||
        !/^[A-Za-z0-9+/=\s]+$/u.test($)
      )
        throw e("backup-invalid");
      let Z = Buffer.from($.replace(/\s+/gu, ""), "base64");
      if (Z.length < 16 || Z.length > 67108864) throw e("backup-invalid");
      (await this.#U(), await this.#N([this.#$], !1, []));
      let N = await this.#O();
      if (N.length >= 1990) throw e("backup-list-too-large");
      let Y = randomUUID(),
        _ = this.#V(Y),
        X = Z1(this.#$, `.import-${Y}.tmp`),
        G = await F4(X, "wx", 384);
      try {
        (await G.writeFile(Z), await G.sync());
      } finally {
        await G.close();
      }
      try {
        (await this.#N([this.#$], !1, [X]), this.#J.validateBackup(X));
        let U = await _2(X);
        for (let L of N)
          if (
            !L.invalid &&
            (await s(this.#V(L.id).manifest, 16384))?.sha256 === U
          )
            return { id: L.id, reused: !0, items: N, error: this.#z };
        await N9(X, _.data);
        let V = this.#Z(),
          Q = Y2(J) ?? "外部导入";
        return (
          await B0(
            _.manifest,
            {
              version: 1,
              id: Y,
              createdAt: V,
              kind: "manual",
              sha256: U,
              bytes: Z.length,
              note: Q,
            },
            16384,
          ),
          await this.#N([this.#$], !1, [_.data, _.manifest]),
          (this.#z = null),
          {
            id: Y,
            createdAt: V,
            kind: "manual",
            bytes: Z.length,
            note: Q,
            reused: !1,
            items: await this.#O(),
            error: this.#z,
          }
        );
      } finally {
        await Q$(X).catch((U) => {
          if (U.code !== "ENOENT") throw U;
        });
      }
    });
  }
  async #B() {
    let $ = (await this.#O()).filter((J) => J.kind === "automatic");
    for (let J of $.slice(3)) {
      let { paths: Z } = await this.#G(J.id);
      (await Q$(Z.manifest), await Q$(Z.data));
    }
  }
  #W() {
    return this.#X(async () => {
      let $ = await this.#O(),
        J = $.find((Z) => Z.kind === "automatic");
      if (!J || this.#Z() - J.createdAt >= 86400000)
        (await this.#K("automatic"), await this.#B());
      this.#z = null;
    });
  }
  start() {
    if (this.#Y || this.#H) return;
    let $ = () => {
      this.#W().catch(() => {
        this.#z = "backup-unavailable";
      });
    };
    ($(), (this.#Y = setInterval($, 3600000)), this.#Y.unref?.());
  }
  preview($, { excludeBindings = [] } = {}) {
    if (!Array.isArray(excludeBindings) || excludeBindings.length > 1000 ||
        !Array.from(excludeBindings).every((key) => typeof key === "string" && key.trim()))
      return Promise.reject(e("backup-invalid"));
    const excluded = [...new Set(excludeBindings)].sort();
    return this.#X(async () => {
      let { paths: J, manifest: Z } = await this.#G($),
        N = this.#J.previewBackup(J.data, { excludeBindings: excluded }),
        Y = this.#Z();
      for (let [U, V] of this.#L) if (V.expiresAt <= Y) this.#L.delete(U);
      if (this.#L.size >= 128) throw e("backup-preview-capacity");
      let _ = randomUUID(),
        X = Y + 120000,
        G = Y2(Z.note);
      return (
        this.#L.set(_, {
          id: $,
          sha256: Z.sha256,
          excludeBindings: excluded,
          revision: this.#J.revision(),
          expiresAt: X,
        }),
        { ...N, approvalId: _, expiresAt: X, ...(G ? { note: G } : {}) }
      );
    });
  }
  restore($, J) {
    return this.#X(async () => {
      let Z = this.#L.get(J);
      if (!Z || Z.id !== $ || Z.expiresAt <= this.#Z())
        throw e("backup-preview-required");
      if ((this.#L.delete(J), this.#J.revision() !== Z.revision))
        throw e("backup-preview-stale");
      let { paths: N, manifest: Y } = await this.#G($);
      if (Z.sha256 !== Y.sha256) throw e("backup-preview-stale");
      let _ = Z1(this.#$, `.restore-${randomUUID()}.tmp`);
      try {
        if (
          (await YZ(N.data, _, ZZ.COPYFILE_EXCL),
          await this.#N([this.#$], !1, [_]),
          (await _2(_)) !== Y.sha256)
        )
          throw e("backup-checksum-mismatch");
        const plan = this.#J.previewBackup(_, { excludeBindings: Z.excludeBindings });
        if (plan.busy) throw e("backup-restore-busy");
        if (plan.protectedShortfall) throw e("backup-restore-capacity");
        let G = await this.#K("pre-restore");
        return {
          ...(await this.#J.restoreBackup(_, { expectedRevision: Z.revision, excludeBindings: Z.excludeBindings })),
          safetyBackupId: G.id,
        };
      } finally {
        await Q$(_).catch((X) => {
          if (X.code !== "ENOENT") throw X;
        });
      }
    });
  }
  async close() {
    ((this.#H = !0), clearInterval(this.#Y), (this.#Y = null), await this.#Q);
  }
}
export { M4, e };
