import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const TAR_BIN =
  process.platform === "win32"
    ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe")
    : "tar";

export function tarExtract(archivePath, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  execFileSync(TAR_BIN, ["-xzf", archivePath, "-C", destDir], {
    stdio: "pipe",
    windowsHide: true,
  });
}

export function makeTmpHome(prefix = ".dsh-lb-") {
  return fs.mkdtempSync(path.join(os.homedir(), prefix));
}

export function resolvePluginTgz(srcRoot, distDir = process.env.DSH_LINEBOT_DIST_DIR || srcRoot) {
  const pkgPath = path.join(srcRoot, "package.json");
  const version = fs.existsSync(pkgPath)
    ? JSON.parse(fs.readFileSync(pkgPath, "utf8")).version
    : "1.1.3";
  const tgzName = `shuangjin-dsh-weixin-${version}-standalone.tgz`;
  const offline = "离线包与源码";
  return (
    [
      path.join(distDir, tgzName),
      path.join(distDir, offline, tgzName),
      path.join(srcRoot, "build", "plugin.tgz"),
      path.join(srcRoot, "plugin.tgz"),
    ].find((candidate) => fs.existsSync(candidate)) ?? path.join(srcRoot, "plugin.tgz")
  );
}

export async function loadExtendedRuntime(workDir, pluginTgz) {
  const extractDir = path.join(workDir, "pkg-rt");
  fs.mkdirSync(extractDir, { recursive: true });
  tarExtract(pluginTgz, extractDir);
  const libDir = path.join(extractDir, "package", "lib");
  const mod = await import(pathToFileURL(path.join(libDir, "index.js")).href);
  const ex = mod.__SJ_RUNTIME_EXPORTS;
  if (!ex) {
    throw new Error("Missing __SJ_RUNTIME_EXPORTS on bundle lib/index.js");
  }
  return {
    libDir,
    rt: {
      SessionBridge: ex.n$,
      createWeixinBridge: ex.I3,
      createQqBridge: ex.y3,
      QqGateway: ex.N4,
      createWeixinApi: ex.k3,
      openStateStore: ex.x3,
      artifactManager: ex.y$,
      createHarnessAdapter: ex.m6,
      harnessOwnership: ex.A6,
      registerChannelTools: ex.P9,
      listPresets: ex.g6,
      ChannelManager: ex.f4,
      convKey: ex.Q0,
      deliveryReasonCode: ex.v2,
      defaultNotifyPolicy: ex.u3,
      defaultNotifyEvents: ex.V4,
      WeixinRuntime: ex.$4,
      WeixinMonitor: ex.a2,
      cleanupOutboundStaging: ex.cleanupOutboundStaging,
    },
  };
}

export function createMiniReactHarness() {
  const instances = new Map();
  let currentHooks = null;
  let hookIdx = 0;
  let idSeq = 0;
  let pendingEffects = [];
  const attachedRefs = new Map();
  let onStateChange = () => {};

  const depsEqual = (a, b) =>
    Array.isArray(a) &&
    Array.isArray(b) &&
    a.length === b.length &&
    a.every((v, i) => Object.is(v, b[i]));

  const getInst = (p) => {
    let inst = instances.get(p);
    if (!inst) {
      inst = { hooks: [], id: `id-${++idSeq}` };
      instances.set(p, inst);
    }
    return inst;
  };

  const React = {
    Fragment: Symbol.for("react.fragment"),
    Component: class {},
    createElement(type, props, ...children) {
      return {
        type,
        props: {
          ...(props || {}),
          children: children
            .flat(Infinity)
            .filter((c) => c !== null && c !== undefined && c !== false && c !== true),
        },
      };
    },
    useState(init) {
      const idx = hookIdx++;
      const inst = currentHooks;
      if (!(idx in inst.hooks)) {
        inst.hooks[idx] = typeof init === "function" ? init() : init;
      }
      const set = (upd) => {
        const next = typeof upd === "function" ? upd(inst.hooks[idx]) : upd;
        if (!Object.is(next, inst.hooks[idx])) {
          inst.hooks[idx] = next;
          onStateChange();
        }
      };
      return [inst.hooks[idx], set];
    },
    useReducer(reducer, init, initArg) {
      const idx = hookIdx++;
      const inst = currentHooks;
      if (!(idx in inst.hooks)) {
        inst.hooks[idx] = initArg !== undefined ? initArg(init) : init;
      }
      return [
        inst.hooks[idx],
        (act) => {
          inst.hooks[idx] = reducer(inst.hooks[idx], act);
          onStateChange();
        },
      ];
    },
    useRef(init) {
      const idx = hookIdx++;
      const inst = currentHooks;
      if (!(idx in inst.hooks)) inst.hooks[idx] = { current: init };
      return inst.hooks[idx];
    },
    useMemo(fn, deps) {
      const idx = hookIdx++;
      const inst = currentHooks;
      const prev = inst.hooks[idx];
      if (!prev || !depsEqual(prev.deps, deps)) {
        inst.hooks[idx] = { val: fn(), deps };
      }
      return inst.hooks[idx].val;
    },
    useCallback(fn, deps) {
      return React.useMemo(() => fn, deps);
    },
    useEffect(fn, deps) {
      const idx = hookIdx++;
      const inst = currentHooks;
      const prev = inst.hooks[idx];
      if (!prev || !deps || !depsEqual(prev.deps, deps)) {
        inst.hooks[idx] = { deps, cleanup: prev?.cleanup };
        pendingEffects.push(() => {
          if (typeof inst.hooks[idx]?.cleanup === "function") {
            inst.hooks[idx].cleanup();
          }
          inst.hooks[idx].cleanup = fn();
        });
      }
    },
    useId: () => currentHooks.id,
    useSyncExternalStore: (_sub, getSnap) => getSnap(),
  };

  function makeDomNode(type, props) {
    let focusCount = 0;
    const node = {
      tag: type,
      props,
      get focusCount() {
        return focusCount;
      },
      focus() {
        focusCount += 1;
      },
    };
    return node;
  }

  function expand(node, pathPrefix = "root") {
    if (node == null || typeof node !== "object") return node;
    if (Array.isArray(node)) {
      return node.map((c, i) => expand(c, `${pathPrefix}[${i}]`));
    }
    if (node.type === React.Fragment) {
      return expand(node.props.children, `${pathPrefix}.frag`);
    }
    if (typeof node.type === "function") {
      if (node.type.prototype && typeof node.type.prototype.render === "function") {
        const cmp = new node.type(node.props || {});
        cmp.props = node.props || {};
        cmp.state = cmp.state || {};
        return expand(cmp.render(), `${pathPrefix}:${node.type.name || "cls"}`);
      }
      const instKey = `${pathPrefix}:${node.type.name || "fn"}:${node.props?.key ?? ""}`;
      const inst = getInst(instKey);
      const prevHooks = currentHooks;
      const prevIdx = hookIdx;
      currentHooks = inst;
      hookIdx = 0;
      const rendered = node.type(node.props || {});
      currentHooks = prevHooks;
      hookIdx = prevIdx;
      return expand(rendered, instKey);
    }
    if (typeof node.type === "string" && node.props?.ref && typeof node.props.ref === "object") {
      const refKey = `${pathPrefix}:${node.type}`;
      let domNode = attachedRefs.get(refKey);
      if (!domNode) {
        domNode = makeDomNode(node.type, node.props);
        attachedRefs.set(refKey, domNode);
      } else {
        domNode.props = node.props;
      }
      node.props.ref.current = domNode;
    }
    return {
      ...node,
      props: {
        ...(node.props || {}),
        children: expand(node.props?.children, pathPrefix),
      },
    };
  }

  function flushEffects() {
    const list = pendingEffects.splice(0);
    for (const eff of list) eff();
  }

  function findAll(tree, pred, out = []) {
    if (!tree) return out;
    if (Array.isArray(tree)) {
      for (const item of tree) findAll(item, pred, out);
      return out;
    }
    if (typeof tree === "object") {
      if (pred(tree)) out.push(tree);
      if (tree.props?.children) findAll(tree.props.children, pred, out);
    }
    return out;
  }

  function textOf(tree) {
    if (tree == null || typeof tree === "boolean") return "";
    if (typeof tree === "string" || typeof tree === "number") return String(tree);
    if (Array.isArray(tree)) return tree.map(textOf).join("");
    if (typeof tree === "object") return textOf(tree.props?.children);
    return "";
  }

  return {
    React,
    expand,
    flushEffects,
    findAll,
    textOf,
    setOnStateChange(fn) {
      onStateChange = fn || (() => {});
    },
    render(el) {
      const tree = expand(el, "root");
      flushEffects();
      return tree;
    },
    unmountAll() {
      for (const inst of instances.values()) {
        for (const h of inst.hooks) {
          if (h && typeof h.cleanup === "function") h.cleanup();
        }
      }
      instances.clear();
      attachedRefs.clear();
      pendingEffects.length = 0;
    },
  };
}
