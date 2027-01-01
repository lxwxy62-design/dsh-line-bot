import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  MAIN_SETTINGS_CSS,
  SIDEBAR_SETTINGS_CSS,
  buildSidebarMarksCss,
} from "../src/client/styles.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");

function readClient(file) {
  return fs.readFileSync(path.join(ROOT, "src", "client", file), "utf8");
}

test("V116-UI-01: modular styles split eliminates Claude blue bleed, separates amber from red, and drops fragile selectors", () => {
  for (const mod of [
    "styles-tokens.js",
    "styles-primitives.js",
    "styles-views.js",
    "styles-responsive.js",
    "styles-sidebar.js",
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, "src", "client", mod)), `Missing ${mod}`);
  }
  assert.ok(SIDEBAR_SETTINGS_CSS.includes(".sjr-settings"));
  assert.match(MAIN_SETTINGS_CSS, /body\[data-dsh-ui-claude\] \.sjr-page \{[^}]*--sj-blue-ink:var\(--dsh-claude-accent-ink,#B05030\)/);
  assert.match(MAIN_SETTINGS_CSS, /--sj-blue-ink:#f5b097/);
  assert.doesNotMatch(MAIN_SETTINGS_CSS, /rgba\(22,119,255,\.12\)/);
  assert.match(MAIN_SETTINGS_CSS, /--sj-amber:#b45309/);
  assert.match(MAIN_SETTINGS_CSS, /--sj-amber-ink:#8a4208/);
  assert.match(MAIN_SETTINGS_CSS, /--sj-amber:#f5be71/);
  assert.match(MAIN_SETTINGS_CSS, /--sj-r-md:10px/);
  assert.match(MAIN_SETTINGS_CSS, /--sj-r-lg:12px/);
  assert.match(MAIN_SETTINGS_CSS, /transform:translateX\(14px\)/);
  assert.doesNotMatch(MAIN_SETTINGS_CSS, /aria-label="机器人备注"/);
  assert.doesNotMatch(MAIN_SETTINGS_CSS, /aria-label="机器人设置"/);
  assert.match(MAIN_SETTINGS_CSS, /input\[data-sjr-field="alias"\]/);
  assert.match(MAIN_SETTINGS_CSS, /\.sjr-tabs\[data-sjr-tabs="bot-settings"\]/);

  const importantCount = (MAIN_SETTINGS_CSS.match(/!important/g) || []).length;
  assert.ok(importantCount <= 60, `Expected <= 60 !important declarations, got ${importantCount}`);

  const marksCss = buildSidebarMarksCss({
    weixinPath: "M0 0h1v1H0z",
    qqPath: "M0 0h1v1H0z",
    wxColor: "#1a8a52",
    qqColor: "#2b66d4",
  });
  assert.doesNotMatch(marksCss, />span:first-child/);
  assert.doesNotMatch(marksCss, /\[data-sjr-channel-mark\] \.sjr-session-marks\s*\{\s*display:none/);
  assert.match(marksCss, /\[data-sjr-channel-mark-fallback\] \[data-sjr-mark-target\]::before/);
  assert.match(marksCss, /\[data-sjr-channel-mark-fallback\] \[data-sjr-mark-target\]::after/);
});

test("V116-UI-02: ConfirmBar uses non-modal region semantics, focus restore, stack-top Escape, A merges className, ToastHost ref-stable", () => {
  const ui = readClient("ui-primitives.js");
  assert.match(ui, /className: `sjr-link \$\{n\}`\.trim\(\)/);
  assert.match(ui, /role: "region"/);
  assert.match(ui, /"aria-describedby": descId/);
  assert.match(ui, /"data-sjr-confirm": "true"/);
  assert.doesNotMatch(ui, /"aria-modal":\s*"true"/);
  assert.match(ui, /prevFocusRef\.current/);
  assert.match(ui, /activeConfirmStack\[activeConfirmStack\.length - 1\] === token/);
  assert.match(ui, /onDismissRef\.current = d/);
  assert.match(ui, /\}, \[t\]\);/);
  assert.match(ui, /function isImeComposing\(ev\)/);
  assert.match(ui, /function prefersReducedMotionNow\(\)/);
});

test("V116-UI-03: quiet-hours draft separation prevents fake saves and advanced summary shows chevron", () => {
  const cards = readClient("account-cards.js");
  assert.match(cards, /lastValidQuietRef/);
  assert.match(cards, /if \(draftOnly && d\.quiet\?\.enabled && !validPair\(d\.quiet\)\)/);
  assert.match(cards, /其他设置仍会立即生效/);
  assert.match(cards, /"高级设置",\s*e\(re, \{ name: "chevron"/);
  assert.match(cards, /"data-collapsible": collapsible \? "true" : void 0/);
  assert.match(cards, /tm && !a/);
  assert.match(cards, /N \? "复查" : "检查状态"/);
  assert.match(cards, /"收起"/);
});

test("V116-UI-04: stale ConfirmBars cleared in workspace/backup, reminder recipients never fall back to prior selection, IME guards wired", () => {
  const ws = readClient("workspace-section.js");
  assert.match(ws, /updateDraftPath = \(next\) => \{\s*m\(next\);\s*setCf\(null\);\s*\}/);
  assert.match(ws, /pathRef\.current\.trim\(\) !== d/);
  assert.match(ws, /isImeComposing\(w\)/);
  assert.match(ws, /isImeComposing\(d\)/);
  assert.match(ws, /"data-sjr-field": "alias"/);
  assert.match(ws, /"data-sjr-tabs": r === "sjr-bot-tab" \? "bot-settings" : void 0/);
  assert.match(ws, /上次连接 "\+ie\(r\.lastConnectedAt\)/);

  const diag = readClient("diagnostics-view.js");
  assert.match(diag, /selectedIdRef\.current !== sel \|\| previewRef\.current\?\.approvalId !== ap/);
  assert.match(diag, /listErr/);
  assert.match(diag, /sjr-ops-reviews-heading/);
  assert.match(diag, /pendingItems\.length/);
  assert.match(diag, /reviewedItems\.length/);
  assert.match(diag, /sjr-subpage-head/);

  const qr = readClient("qr-connect.js");
  assert.match(qr, /!isImeComposing\(o\) && o\.key === "Enter"/);

  const rem = readClient("reminders-view.js");
  assert.match(rem, /matchRecipients = \(g\) =>/);
  assert.match(rem, /v\(matched\);/);
  assert.doesNotMatch(rem, /if \(h\.length\) v\(h\);/);
  assert.match(rem, /prefersReducedMotionNow\(\) \? "auto" : "smooth"/);
  assert.match(rem, /ja\(g\.currentAt \?\? g\.dueAt\)/);

  // Check relative time rounding bug ("1 小时 60 分后") is fixed
  const fnMatch = rem.match(/function ja\(r, a = Date\.now\(\)\) \{[\s\S]*?\n\}/);
  assert.ok(fnMatch, "ja() must exist");
  const ja = new Function(`${fnMatch[0]}\nreturn ja;`)();
  const base = 1_700_000_000_000;
  assert.equal(ja(base + 119.9 * 60_000, base), "2 小时后");
  assert.doesNotMatch(ja(base + 119.9 * 60_000, base), /60 分/);
});

test("V116-UI-05: sidebar-marks prefers leading slot SVG, drops direct-child fallback, and rebinds detached root", () => {
  const marks = readClient("sidebar-marks.js");
  assert.match(marks, /hasLeadingSlot/);
  assert.match(marks, /data-sjr-channel-mark-fallback/);
  assert.match(marks, /data-sjr-mark-target/);
  assert.match(marks, /rootGuard/);
  assert.match(marks, /observedRoot\.isConnected === !1/);

  const entry = readClient("entry.js");
  assert.match(entry, /getComputedStyle\(w, "::before"\)\.content !== "none"/);
  assert.match(entry, /filter\(Boolean\)\.join\(" "\)/);
  assert.match(entry, /dismissToast = React\.useCallback/);
  assert.match(entry, /"data-subpage": isSubpage \? "true" : void 0/);
});

test("V116-UI-06: sidebar-marks evicts detached mark targets across repeated node replacements", () => {
  const makeEl = (tag, attrs = {}) => {
    const map = new Map(Object.entries(attrs));
    const el = {
      tagName: tag.toUpperCase(),
      nodeType: 1,
      parentElement: null,
      children: [],
      removedCalls: [],
      get isConnected() {
        let cur = this;
        while (cur) {
          if (cur === doc.documentElement) return true;
          cur = cur.parentElement;
        }
        return false;
      },
      get firstElementChild() {
        return this.children[0] ?? null;
      },
      classList: { contains: () => false },
      closest: () => null,
      getAttribute: (k) => (map.has(k) ? map.get(k) : null),
      hasAttribute: (k) => map.has(k),
      setAttribute: (k, v) => {
        map.set(k, String(v));
      },
      removeAttribute: (k) => {
        el.removedCalls.push(k);
        map.delete(k);
      },
      appendChild(child) {
        child.parentElement = this;
        this.children.push(child);
        return child;
      },
      replaceChild(next, prev) {
        const idx = this.children.indexOf(prev);
        if (idx === -1) throw new Error("prev not found");
        prev.parentElement = null;
        next.parentElement = this;
        this.children[idx] = next;
        return prev;
      },
      querySelectorAll(selector) {
        const out = [];
        const match = (node) => {
          if (selector === '[data-pane="sidebar"],[role="tree"]')
            return node.getAttribute("data-pane") === "sidebar" || node.getAttribute("role") === "tree";
          if (selector === '[role="treeitem"][data-row-key^="session:"]')
            return (
              node.getAttribute("role") === "treeitem" &&
              (node.getAttribute("data-row-key") ?? "").startsWith("session:")
            );
          if (selector === "[data-sjr-mark-target]")
            return node.hasAttribute("data-sjr-mark-target");
          return false;
        };
        const walk = (node) => {
          for (const ch of node.children) {
            if (match(ch)) out.push(ch);
            walk(ch);
          }
        };
        walk(this);
        return out;
      },
      querySelector(selector) {
        if (selector === ".sjr-session-marks--leading .sjr-session-mark svg") return null;
        if (selector === "[data-slot-item], [data-row-icon]") {
          return this.children.find(
            (ch) => ch.hasAttribute("data-slot-item") || ch.hasAttribute("data-row-icon"),
          ) ?? null;
        }
        return this.querySelectorAll(selector)[0] ?? null;
      },
    };
    return el;
  };

  const html = makeEl("html");
  const body = makeEl("body");
  const sidebar = makeEl("div", { "data-pane": "sidebar" });
  const row = makeEl("div", { role: "treeitem", "data-row-key": "session:s1" });
  let currentIcon = makeEl("span");
  row.appendChild(currentIcon);
  sidebar.appendChild(row);
  body.appendChild(sidebar);
  html.appendChild(body);
  const doc = {
    documentElement: html,
    body,
    querySelectorAll: (sel) => html.querySelectorAll(sel),
    querySelector: (sel) => html.querySelector(sel),
  };

  const observers = [];
  class FakeObserver {
    constructor(cb) {
      this.cb = cb;
      this.targets = [];
      observers.push(this);
    }
    observe(target) {
      this.targets.push(target);
    }
    disconnect() {
      this.targets = [];
    }
    emit(records) {
      this.cb(records);
    }
  }

  const marksSrc = readClient("sidebar-marks.js");
  const vrStart = marksSrc.indexOf("function Vr(");
  const vrEnd = marksSrc.indexOf("\nvar Ne = React.createElement");
  assert.ok(vrStart >= 0 && vrEnd > vrStart, "Vr() must be extractable from sidebar-marks.js");
  const Vr = new Function(`${marksSrc.slice(vrStart, vrEnd)}\nreturn Vr;`)();

  const snapshot = new Map([["s1", ["weixin"]]]);
  const store = {
    getSnapshot: () => snapshot,
    subscribe: () => () => {},
  };
  let scheduled = [];
  let nextTimerId = 1;
  const flush = () => {
    const batch = scheduled;
    scheduled = [];
    for (const item of batch) item.fn();
  };
  const unmount = Vr(doc, store, {
    Observer: FakeObserver,
    schedule: (fn) => {
      const id = nextTimerId++;
      scheduled.push({ id, fn });
      return id;
    },
    cancel: (id) => {
      scheduled = scheduled.filter((item) => item.id !== id);
    },
  });

  const mainObserver = observers[0];
  assert.ok(mainObserver, "observer should be registered");
  assert.equal(currentIcon.hasAttribute("data-sjr-mark-target"), true);

  const detached = [];
  for (let i = 0; i < 20; i++) {
    const oldIcon = currentIcon;
    const nextIcon = makeEl("span");
    row.replaceChild(nextIcon, oldIcon);
    detached.push(oldIcon);
    currentIcon = nextIcon;
    mainObserver.emit([
      { type: "childList", target: row, addedNodes: [nextIcon], removedNodes: [oldIcon] },
    ]);
    flush();
    assert.equal(currentIcon.hasAttribute("data-sjr-mark-target"), true);
    assert.equal(oldIcon.hasAttribute("data-sjr-mark-target"), false);
  }

  const removedBeforeUnmount = detached.map((el) => el.removedCalls.length);
  assert.ok(removedBeforeUnmount.every((n) => n === 1), "each detached node should be cleaned once during eviction");
  const liveBeforeUnmount = currentIcon.removedCalls.length;

  unmount();

  assert.deepEqual(
    detached.map((el) => el.removedCalls.length),
    removedBeforeUnmount,
    "unmount must not touch already-evicted detached nodes",
  );
  assert.equal(currentIcon.removedCalls.length, liveBeforeUnmount + 1);
  assert.equal(currentIcon.hasAttribute("data-sjr-mark-target"), false);
});

test("V116-UI-07: reminders-view guards mid-edit owner changes with preserveBinding/allowRebind and maps reminder-rebind-required", () => {
  const ui = readClient("ui-primitives.js");
  assert.match(ui, /"reminder-rebind-required":\s*"[^"]+"/);

  const rem = readClient("reminders-view.js");
  assert.match(rem, /\[editNeedsRebind, setEditNeedsRebind\] = React\.useState\(!1\)/);
  assert.match(rem, /\[rebindExplicit, setRebindExplicit\] = React\.useState\(!1\)/);
  assert.match(rem, /const needsRebind = Boolean\(g\.needsRebind\) \|\| versionMismatch;/);
  assert.match(rem, /setEditNeedsRebind\(needsRebind\)/);
  assert.match(rem, /setRebindExplicit\(!0\)/);
  assert.match(rem, /editSnapshotRef/);
  assert.match(rem, /bindingVersion/);
  assert.match(rem, /preserveBinding,/);
  assert.match(rem, /allowRebind:\s*editNeedsRebind/);
  assert.match(rem, /let latest = await r\("reminder\.list", \{\}\);/);
  assert.match(rem, /if \(cur\?\.needsRebind\) \{/);
  assert.match(rem, /v\(\[\]\)/);
});

test("V116-UI-08: WCAG AA primary button contrast across all 4 themes, badge offset, neutral footer badge, backup chevron, and permanent reviews tab", () => {
  const srgbToLin = (c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const lum = ([r, g, b]) => 0.2126 * srgbToLin(r) + 0.7152 * srgbToLin(g) + 0.0722 * srgbToLin(b);
  const contrast = (a, b) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const mixBlack = ([r, g, b], pct) => [r, g, b].map((v) => Math.round(v * pct));

  const themes = {
    deepseekLight: [0x12, 0x5e, 0xc8],
    deepseekDark: [0x18, 0x5e, 0xb8],
    claudeLight: mixBlack([0xd9, 0x77, 0x57], 0.76),
    claudeDark: mixBlack([0xe2, 0x8c, 0x6e], 0.68),
  };
  for (const [name, rgb] of Object.entries(themes)) {
    const ratio = contrast(rgb, [255, 255, 255]);
    assert.ok(ratio >= 4.5, `${name} primary button white-text contrast ${ratio.toFixed(2)}:1 must be >= 4.5:1`);
  }

  assert.match(MAIN_SETTINGS_CSS, /--sj-primary-fill:/);
  assert.match(MAIN_SETTINGS_CSS, /color-mix\(in srgb,var\(--sj-blue\) 76%,#000\)/);
  assert.match(MAIN_SETTINGS_CSS, /color-mix\(in srgb,var\(--sj-blue\) 68%,#000\)/);
  assert.match(MAIN_SETTINGS_CSS, /\.sjr-icon-tool-badge \{[^}]*top:-6px; right:-6px;[^}]*box-shadow:0 0 0 2px var\(--sj-bg\)/);
  assert.match(MAIN_SETTINGS_CSS, /\.sjr-session-badge \{[^}]*color:var\(--sj-ink\)/);
  assert.match(MAIN_SETTINGS_CSS, /\.sjr-reminder-presets \{ display:grid; grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);

  const cards = readClient("account-cards.js");
  assert.match(cards, /const shouldConfirm = confirmBinding === !0;/);
  assert.match(cards, /confirmBinding: shouldConfirm,/);
  assert.match(cards, /quietDirtyRef/);
  assert.match(cards, /quietSeqRef/);

  const ws = readClient("workspace-section.js");
  assert.match(ws, /confirmBinding: !0/);
  assert.match(ws, /confirmBinding: !1/);
  assert.match(ws, /aliasDirtyRef/);
  assert.match(ws, /aliasSeqRef/);

  const diag = readClient("diagnostics-view.js");
  assert.match(diag, /\["reviews", "核对"\]/);
  assert.match(diag, /previewSeqRef/);
  assert.match(diag, /"备份说明", e\(re, \{ name: "chevron"/);
  assert.match(diag, /定时提醒（\$\{u\} 条待提醒）/);
  assert.match(diag, /状态与数据（\$\{f\} 条待核对）/);

  const ui = readClient("ui-primitives.js");
  assert.match(ui, /activeConfirmStack\[activeConfirmStack\.length - 1\] === tokenRef\.current/);
  assert.match(ui, /!isImeComposing\(ev\)/);

  const entry = readClient("entry.js");
  assert.doesNotMatch(entry, /import \{ mr, vr \}/);
  assert.doesNotMatch(entry, /\bar = async \(\) =>/);

  const marks = readClient("sidebar-marks.js");
  assert.match(marks, /observedRoot\.isConnected === !1 \|\|/);
  assert.match(marks, /l\.has\(d\.target\)/);

  const rem = readClient("reminders-view.js");
  assert.match(rem, /工作日（北京时间周一至周五）/);
  assert.match(rem, /原提醒时间已过期或临近触发，已保留原时间/);
  assert.match(rem, /matchesOriginal/);
  assert.match(rem, /提醒已更新。/);
});

test("V116-UI-09: sidebar-marks immediately clears marks when root detaches without replacement and notices delayed row child", () => {
  const makeEl = (tag, attrs = {}) => {
    const map = new Map(Object.entries(attrs));
    const el = {
      tagName: tag.toUpperCase(),
      nodeType: 1,
      parentElement: null,
      children: [],
      get isConnected() {
        let cur = this;
        while (cur) {
          if (cur === doc.documentElement) return true;
          cur = cur.parentElement;
        }
        return false;
      },
      get firstElementChild() { return this.children[0] ?? null; },
      classList: { contains: () => false },
      closest: () => null,
      getAttribute: (k) => (map.has(k) ? map.get(k) : null),
      hasAttribute: (k) => map.has(k),
      setAttribute: (k, v) => { map.set(k, String(v)); },
      removeAttribute: (k) => { map.delete(k); },
      appendChild(child) { child.parentElement = this; this.children.push(child); return child; },
      removeChild(child) {
        const idx = this.children.indexOf(child);
        if (idx >= 0) { this.children.splice(idx, 1); child.parentElement = null; }
      },
      querySelectorAll(selector) {
        const out = [];
        const walk = (node) => {
          for (const ch of node.children) {
            if (selector === '[data-pane="sidebar"],[role="tree"]' &&
                (ch.getAttribute("data-pane") === "sidebar" || ch.getAttribute("role") === "tree")) out.push(ch);
            if (selector === '[role="treeitem"][data-row-key^="session:"]' &&
                ch.getAttribute("role") === "treeitem" &&
                (ch.getAttribute("data-row-key") ?? "").startsWith("session:")) out.push(ch);
            if (selector === "[data-sjr-mark-target]" && ch.hasAttribute("data-sjr-mark-target")) out.push(ch);
            walk(ch);
          }
        };
        walk(this);
        return out;
      },
      querySelector(sel) {
        if (sel === ".sjr-session-marks--leading .sjr-session-mark svg") return null;
        if (sel === "[data-slot-item], [data-row-icon]") return null;
        return this.querySelectorAll(sel)[0] ?? null;
      },
    };
    return el;
  };
  const html = makeEl("html");
  const body = makeEl("body");
  const sidebar = makeEl("div", { "data-pane": "sidebar" });
  const row = makeEl("div", { role: "treeitem", "data-row-key": "session:s1" });
  sidebar.appendChild(row);
  body.appendChild(sidebar);
  html.appendChild(body);
  const doc = {
    documentElement: html,
    body,
    querySelectorAll: (s) => html.querySelectorAll(s),
    querySelector: (s) => html.querySelector(s),
  };
  const observers = [];
  class FakeObserver {
    constructor(cb) { this.cb = cb; observers.push(this); }
    observe() {}
    disconnect() {}
    emit(records) { this.cb(records); }
  }
  const marksSrc = readClient("sidebar-marks.js");
  const Vr = new Function(`${marksSrc.slice(marksSrc.indexOf("function Vr("), marksSrc.indexOf("\nvar Ne = React.createElement"))}\nreturn Vr;`)();
  let queue = [];
  const flush = () => { const b = queue; queue = []; for (const fn of b) fn(); };
  const unmount = Vr(doc, { getSnapshot: () => new Map([["s1", ["qq"]]]), subscribe: () => () => {} }, {
    Observer: FakeObserver,
    schedule: (fn) => { queue.push(fn); return queue.length; },
    cancel: () => {},
  });
  const [mainObs, rootGuard] = observers;
  // Initially empty row has no mark target, then a plain icon span is appended late
  assert.equal(row.firstElementChild, null);
  const lateSpan = makeEl("span");
  row.appendChild(lateSpan);
  mainObs.emit([{ type: "childList", target: row, addedNodes: [lateSpan], removedNodes: [] }]);
  flush();
  assert.equal(lateSpan.hasAttribute("data-sjr-mark-target"), true);
  // Detach entire sidebar with NO replacement root -> rootGuard must clear stale target immediately
  body.removeChild(sidebar);
  rootGuard.emit([{ type: "childList", target: body, addedNodes: [], removedNodes: [sidebar] }]);
  flush();
  assert.equal(lateSpan.hasAttribute("data-sjr-mark-target"), false);
  unmount();
});

test("V116-UI-10: reminders-view preserves seconds, tracks create/edit bindingVersion snapshot, and notification prefs default to confirmBinding: false", () => {
  const rem = readClient("reminders-view.js");
  assert.match(rem, /selectionRef/);
  assert.match(rem, /selectionRef\.current = nextSel;/);
  assert.match(rem, /selectionVersionsRef/);
  assert.match(rem, /接收账号身份已变化，已取消旧勾选，请核对后重新选择。/);
  assert.match(rem, /step:\s*l\.length > 16 \? 1 : void 0/);
  assert.match(rem, /versionMismatch/);

  // Behavioral check: ye() preserves non-zero seconds and omits :00 when zero
  const yeMatch = rem.match(/function ye\(r\) \{[\s\S]*?\n\}/);
  const parseMatch = rem.match(/function parseLocalDateTime\(r\) \{[\s\S]*?\n\}/);
  assert.ok(yeMatch && parseMatch);
  const { ye, parseLocalDateTime } = new Function(`${yeMatch[0]}\n${parseMatch[0]}\nreturn { ye, parseLocalDateTime };`)();
  const withSec = new Date(2030, 0, 15, 9, 30, 45, 0).getTime();
  const zeroSec = new Date(2030, 0, 15, 9, 30, 0, 0).getTime();
  const formattedSec = ye(withSec);
  const formattedZero = ye(zeroSec);
  assert.equal(formattedSec, "2030-01-15T09:30:45");
  assert.equal(formattedZero, "2030-01-15T09:30");
  assert.equal(parseLocalDateTime(formattedSec), withSec);
});
