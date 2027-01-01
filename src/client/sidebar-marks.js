/**
 * Sidebar session tree channel badges & MutationObserver injector (_r)
 */
import * as React from "react";
import { buildSidebarMarksCss } from "./styles.js";
import { SidebarMarkBoundary } from "./error-boundary.js";
import {
  Le,
  Me,
  Oe,
  QQ_ICON_COLOR,
  Ve,
  WEIXIN_ICON_COLOR,
} from "./ui-primitives.js";
function Lr(
  r,
  {
    interval: a = 30000,
    schedule: n = setTimeout,
    cancel: s = clearTimeout,
    storage: i = null,
  } = {},
) {
  let t = new Map(),
    l = !1;
  try {
    let z = JSON.parse(
      i?.getItem("shuangjin-weixin:session-origins:v1") ?? "[]",
    );
    if (Array.isArray(z)) {
      for (let R of z.slice(-500))
        if (
          Array.isArray(R) &&
          typeof R[0] === "string" &&
          R[0].trim() &&
          R[0].length <= 4096 &&
          Array.isArray(R[1])
        ) {
          let q = R[1].filter((M) => M === "qq" || M === "weixin");
          if (q.length) t.set(R[0], new Set(q));
        }
    }
  } catch {}
  let f = new Map([...t].map(([z, R]) => [z, [...R].sort()])),
    u = !0,
    m,
    w,
    v,
    j = new Map(),
    c = new Set();
  function d(z, R, q) {
    return new Promise((M, $) => {
      if (q.aborted) {
        $(q.reason);
        return;
      }
      let E = () => {
        (q.removeEventListener("abort", E), $(q.reason));
      };
      (q.addEventListener("abort", E, { once: !0 }),
        Promise.resolve()
          .then(() => r(z, R, q))
          .then(M, $)
          .finally(() => q.removeEventListener("abort", E)));
    });
  }
  function b(z) {
    if (
      f.size === z.size &&
      [...z].every(([q, M]) => f.get(q)?.join(",") === M.join(","))
    )
      return;
    f = z;
    for (let q of c) q();
  }
  function N(z) {
    if (!i) return z;
    for (let [q, M] of z) {
      let $ = t.get(q) ?? new Set();
      for (let E of M) $.add(E);
      (t.delete(q), t.set(q, $));
    }
    while (t.size > 500) t.delete(t.keys().next().value);
    let R = new Map([...t].map(([q, M]) => [q, [...M].sort()]));
    try {
      let q = JSON.stringify([...R]);
      (i.setItem("shuangjin-weixin:session-origins:v1", q),
        (l = i.getItem("shuangjin-weixin:session-origins:v1") === q));
    } catch {
      l = !1;
    }
    return R;
  }
  async function y() {
    if (u || v) return v;
    let z = new AbortController();
    w = z;
    let R = AbortSignal.any([z.signal, AbortSignal.timeout(12000)]);
    return (
      (v = (async () => {
        try {
          let q = await d("status", {}, R);
          if ((R.throwIfAborted(), !Array.isArray(q?.bots))) return;
          let M = q.bots.filter(
              (Q) =>
                Q &&
                ["weixin", "qq"].includes(Q.channel) &&
                typeof Q.botId === "string" &&
                Q.botId &&
                Q.ownerBound,
            ),
            $ = M.filter((Q) => !Q.needsAdoption),
            E = new Map();
          if (q.capabilities?.manualSessionMarks === !0)
            try {
              let Q = await d(
                  "marks.list",
                  {},
                  AbortSignal.any([R, AbortSignal.timeout(2500)]),
                ),
                T = new Map();
              for (let D of Array.isArray(Q?.items) ? Q.items : []) {
                if (
                  !M.some(
                    (ae) => ae.channel === D?.channel && ae.botId === D?.botId,
                  ) ||
                  typeof D.sessionId !== "string" ||
                  !D.sessionId.trim() ||
                  D.sessionId.length > 4096
                )
                  continue;
                let _ = E.get(D.sessionId) ?? new Set();
                (_.add(D.channel), E.set(D.sessionId, _));
                let ne = T.get(D.sessionId) ?? new Set();
                (ne.add(D.channel), T.set(D.sessionId, ne));
              }
              j = T;
            } catch {}
          let U = [];
          for (let Q of $)
            if (Object.hasOwn(Q, "currentSessionId")) {
              let T = Q.currentSessionId;
              if (typeof T === "string" && T.trim() && T.length <= 4096) {
                let D = E.get(T) ?? new Set();
                (D.add(Q.channel), E.set(T, D));
              }
            } else U.push(Q);
          for (let Q = 0; Q < U.length; Q += 4) {
            R.throwIfAborted();
            let T = await Promise.all(
              U.slice(Q, Q + 4).map(async (D) => {
                try {
                  return {
                    channel: D.channel,
                    value: await d(
                      "session.list",
                      { channel: D.channel, botId: D.botId },
                      R,
                    ),
                  };
                } catch {
                  return null;
                }
              }),
            );
            for (let D of T) {
              let _ = D?.value?.needsAdoption
                ? null
                : D?.value?.current?.sessionId;
              if (typeof _ !== "string" || !_.trim() || _.length > 4096)
                continue;
              let ne = E.get(_) ?? new Set();
              (ne.add(D.channel), E.set(_, ne));
            }
          }
          if (!u && !R.aborted)
            b(N(new Map([...E].map(([Q, T]) => [Q, [...T].sort()]))));
        } catch {
          if (!u && !i) b(new Map());
        }
      })().finally(() => {
        if (w === z) w = null;
        v = null;
      })),
      v
    );
  }
  let lastIngestAt = 0;
  async function C() {
    if (u) return;
    if (
      (typeof document > "u" || document.visibilityState !== "hidden") &&
      Date.now() - lastIngestAt >= 10000
    )
      await y();
    if (!u) m = n(C, a);
  }
  function p(z) {
    if (u || !Array.isArray(z?.bots)) return;
    lastIngestAt = Date.now();
    let R = z.bots.filter(
      (M) =>
        M &&
        ["weixin", "qq"].includes(M.channel) &&
        typeof M.botId === "string" &&
        M.botId &&
        M.ownerBound &&
        !M.needsAdoption,
    );
    if (!R.every((M) => Object.hasOwn(M, "currentSessionId"))) return;
    let q = new Map();
    for (let [M, $] of j) q.set(M, new Set($));
    for (let M of R) {
      let $ = M.currentSessionId;
      if (typeof $ === "string" && $.trim() && $.length <= 4096) {
        let E = q.get($) ?? new Set();
        (E.add(M.channel), q.set($, E));
      }
    }
    b(N(new Map([...q].map(([M, $]) => [M, [...$].sort()]))));
  }
  return {
    getSnapshot: () => f,
    historyPersisted: () => l,
    subscribe(z) {
      return (c.add(z), () => c.delete(z));
    },
    refresh: y,
    ingestStatus: p,
    start() {
      if (!u) return;
      ((u = !1), C());
    },
    stop() {
      ((u = !0), s(m), w?.abort(), (w = null), c.clear());
    },
  };
}
function Vr(
  r,
  a,
  {
    Observer: n = typeof MutationObserver < "u" ? MutationObserver : null,
    schedule: s = setTimeout,
    cancel: i = clearTimeout,
  } = {},
) {
  if (typeof n !== "function" || !r?.documentElement) return () => {};
  let o = null,
    t = !1,
    l = new Set(),
    targets = new Set();
  function clearFallback(row) {
    row.removeAttribute("data-sjr-channel-mark-fallback");
    row.removeAttribute("data-sjr-channel-mark");
    for (let el of row.querySelectorAll?.("[data-sjr-mark-target]") ?? []) {
      el.removeAttribute("data-sjr-mark-target");
      targets.delete(el);
    }
  }
  function findSessionRoot() {
    let trees = [...(r.querySelectorAll?.('[data-pane="sidebar"],[role="tree"]') ?? [])];
    return (
      trees.find((el) => el.querySelector?.('[role="treeitem"][data-row-key^="session:"]')) ??
      r.querySelector?.('[data-pane="sidebar"]') ??
      trees[0] ??
      null
    );
  }
  function pickFallbackTarget(row) {
    let children = row.children ? [...row.children] : [];
    let directSpan = children.find(
      (ch) => ch.tagName === "SPAN" && !ch.hasAttribute("data-slot-item"),
    );
    if (directSpan) return directSpan;
    let nestedSlot = row.querySelector?.('[data-slot-item], [data-row-icon]');
    if (nestedSlot && nestedSlot !== row) return nestedSlot;
    return row.firstElementChild ?? null;
  }
  function f() {
    if (((o = null), t)) return;
    let c = a.getSnapshot();
    if (c.size === 0 && l.size === 0 && targets.size === 0) return;
    let rootScope = findSessionRoot() ?? r;
    let d = new Set();
    let activeTargets = new Set();
    for (let b of rootScope.querySelectorAll(
      '[role="treeitem"][data-row-key^="session:"]',
    )) {
      let N = b.getAttribute("data-row-key"),
        y = c.get(N.slice(8)) ?? [],
        C = ["weixin", "qq"].filter((p) => y.includes(p)).join(" ");
      if (C) {
        d.add(b);
        l.add(b);
        let hasLeadingSlot = Boolean(
          b.querySelector?.(".sjr-session-marks--leading .sjr-session-mark svg"),
        );
        if (b.getAttribute("data-sjr-channel-mark") !== C)
          b.setAttribute("data-sjr-channel-mark", C);
        if (hasLeadingSlot) {
          b.removeAttribute("data-sjr-channel-mark-fallback");
          for (let el of b.querySelectorAll?.("[data-sjr-mark-target]") ?? []) {
            el.removeAttribute("data-sjr-mark-target");
            targets.delete(el);
          }
        } else {
          let target = pickFallbackTarget(b);
          if (target) {
            for (let el of b.querySelectorAll?.("[data-sjr-mark-target]") ?? []) {
              if (el !== target) {
                el.removeAttribute("data-sjr-mark-target");
                targets.delete(el);
              }
            }
            if (!target.hasAttribute("data-sjr-mark-target"))
              target.setAttribute("data-sjr-mark-target", "");
            targets.add(target);
            activeTargets.add(target);
            if (b.getAttribute("data-sjr-channel-mark-fallback") !== C)
              b.setAttribute("data-sjr-channel-mark-fallback", C);
          }
        }
      } else if (l.has(b)) {
        clearFallback(b);
        l.delete(b);
      }
    }
    for (let b of l)
      if (!d.has(b)) {
        clearFallback(b);
        l.delete(b);
      }
    for (let el of targets) {
      if (!activeTargets.has(el)) {
        el.removeAttribute?.("data-sjr-mark-target");
        targets.delete(el);
      }
    }
  }
  let u = s === setTimeout ? 120 : 0;
  function m() {
    if (!t && o === null) o = s(f, u);
  }
  let isIgnoredArea = (node) => {
      let el = node?.nodeType === 1 ? node : node?.parentElement;
      return Boolean(
        el?.closest?.(
          '.sjr-page,[data-pane="conversation"],[data-dsh-claude-part~="center-column"],textarea',
        ),
      );
    },
    w = (c) =>
      c.nodeType === 1 &&
      !isIgnoredArea(c) &&
      (c.getAttribute("role") === "treeitem"
        ? (c.getAttribute("data-row-key") ?? "").startsWith("session:")
        : Boolean(
            c.classList?.contains?.("sjr-session-marks--leading") ||
              (c.firstElementChild &&
                c.querySelector(
                  '[role="treeitem"][data-row-key^="session:"],.sjr-session-marks--leading',
                )),
          )),
    hasTreeChange = (list) => {
      for (let node of list) if (w(node)) return !0;
      return !1;
    },
    hasTargetNode = (list) => {
      for (let node of list) {
        if (targets.has(node)) return !0;
        if (
          node?.nodeType === 1 &&
          (node.hasAttribute?.("data-sjr-mark-target") ||
            node.querySelector?.("[data-sjr-mark-target]"))
        )
          return !0;
      }
      return !1;
    },
    v = new n((c) => {
      for (let d of c) {
        if (
          d.type === "attributes"
            ? d.target?.getAttribute?.("role") === "treeitem"
            : !isIgnoredArea(d.target) &&
              (l.has(d.target) ||
                Boolean(d.target?.classList?.contains?.("sjr-session-marks--leading")) ||
                hasTreeChange(d.addedNodes) ||
                hasTreeChange(d.removedNodes) ||
                hasTargetNode(d.removedNodes))
        ) {
          m();
          break;
        }
      }
    });
  let observedRoot = findSessionRoot() || r.documentElement;
  function rebindObserver() {
    if (t) return;
    let nextRoot = findSessionRoot() || r.documentElement;
    if (
      nextRoot !== observedRoot ||
      observedRoot.isConnected === !1
    ) {
      observedRoot = nextRoot;
      v.disconnect();
      v.observe(observedRoot, {
        subtree: !0,
        childList: !0,
        attributes: !0,
        attributeFilter: ["data-row-key"],
      });
    }
  }
  let rootGuard = new n(() => {
    if (
      t ||
      (observedRoot !== r.documentElement && observedRoot.isConnected !== !1)
    )
      return;
    let nextRoot = findSessionRoot();
    if (
      observedRoot.isConnected === !1 ||
      (nextRoot && nextRoot !== observedRoot)
    ) {
      rebindObserver();
      m();
    }
  });
  let fBase = f;
  f = function () {
    rebindObserver();
    fBase();
  };
  v.observe(observedRoot, {
    subtree: !0,
    childList: !0,
    attributes: !0,
    attributeFilter: ["data-row-key"],
  });
  if (observedRoot !== r.documentElement || r.body) {
    rootGuard.observe(r.documentElement, { subtree: !0, childList: !0 });
  }
  let j = a.subscribe(m);
  return (
    f(),
    () => {
      if (((t = !0), v.disconnect(), rootGuard.disconnect(), j(), o !== null))
        i(o);
      for (let c of l) clearFallback(c);
      l.clear();
      for (let el of targets) el.removeAttribute("data-sjr-mark-target");
      targets.clear();
    }
  );
}
var Ne = React.createElement,
  Ia = buildSidebarMarksCss({
    weixinPath: Le,
    qqPath: Ve,
    wxColor: WEIXIN_ICON_COLOR,
    qqColor: QQ_ICON_COLOR,
  });
function Oa({ channel: r }) {
  if (r === "weixin") return Ne(Oe, { size: 18 });
  return Ne(Me, { size: 15 });
}
function _r(r, a) {
  let n = null;
  try {
    n = window.localStorage;
  } catch {}
  let s = Lr(a, { storage: n });
  function i({ sessionId: o, location: t }) {
    let l = React.useSyncExternalStore(
      s.subscribe,
      s.getSnapshot,
      s.getSnapshot,
    ).get(o);
    return l?.length
      ? Ne(
          "span",
          { className: `sjr-session-marks sjr-session-marks--${t}` },
          l.map((f) => {
            let u = f === "weixin" ? "微信" : "QQ";
            return Ne(
              "span",
              {
                className: "sjr-session-mark",
                "data-channel": f,
                title: `${u}对话`,
                "aria-label": `${u}对话`,
                role: "img",
                key: f,
              },
              Ne(Oa, { channel: f }),
            );
          }),
        )
      : null;
  }
  r.effect(() => {
    let o = document.createElement("style");
    ((o.dataset.sjrSessionMarks = ""),
      (o.textContent = Ia),
      document.head.append(o));
    let t = () => {
      if (document.visibilityState === "visible") s.refresh();
    };
    document.addEventListener("visibilitychange", t);
    let l = Vr(document, s);
    s.start();
    return () => {
      (document.removeEventListener("visibilitychange", t),
        l(),
        s.stop(),
        o.remove());
    };
  }, "sj-weixin: session marks");
  for (let [o, t] of [
    ["sidebar.session.row.leading", "leading"],
    ["sidebar.session.row.trailing", "rest"],
    ["sidebar.workspaces.session.row.action", "action"],
  ])
    r.slots.inject(o, () =>
      r.slots.register(
        { name: o, id: `shuangjin-channel-mark-${t}`, order: 100 },
        (l) => Ne(SidebarMarkBoundary, null, Ne(i, { ...l, location: t })),
      ),
    );
  return s;
}

export { Lr, Oa, Vr, _r };
