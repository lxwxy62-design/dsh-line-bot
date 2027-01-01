import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SRC_ROOT = path.resolve(import.meta.dirname, '..');

function createMiniReactTestHarness() {
  const instances = new Map();
  let currentPath = 'root';
  let currentHooks = null;
  let hookIdx = 0;
  let idSeq = 0;
  let pendingEffects = [];
  let onStateChange = () => {};

  const depsEqual = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const getInst = (p) => {
    let inst = instances.get(p);
    if (!inst) {
      inst = { hooks: [], effects: [], id: 'id-' + (++idSeq) };
      instances.set(p, inst);
    }
    return inst;
  };

  const React = {
    Fragment: Symbol('Fragment'),
    Component: class {},
    createElement: (type, props, ...children) => ({
      type,
      props: { ...(props || {}), children: children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== true) },
    }),
    useState: (init) => {
      const idx = hookIdx++;
      const inst = currentHooks;
      if (!(idx in inst.hooks)) inst.hooks[idx] = typeof init === 'function' ? init() : init;
      const set = (upd) => {
        const next = typeof upd === 'function' ? upd(inst.hooks[idx]) : upd;
        if (!Object.is(next, inst.hooks[idx])) {
          inst.hooks[idx] = next;
          onStateChange();
        }
      };
      return [inst.hooks[idx], set];
    },
    useReducer: (reducer, init, initArg) => {
      const idx = hookIdx++;
      const inst = currentHooks;
      if (!(idx in inst.hooks)) inst.hooks[idx] = initArg !== undefined ? initArg(init) : init;
      return [inst.hooks[idx], (act) => { inst.hooks[idx] = reducer(inst.hooks[idx], act); onStateChange(); }];
    },
    useRef: (init) => {
      const idx = hookIdx++;
      const inst = currentHooks;
      if (!(idx in inst.hooks)) inst.hooks[idx] = { current: init };
      return inst.hooks[idx];
    },
    useMemo: (fn, deps) => {
      const idx = hookIdx++;
      const inst = currentHooks;
      const prev = inst.hooks[idx];
      if (!prev || !depsEqual(prev.deps, deps)) inst.hooks[idx] = { val: fn(), deps };
      return inst.hooks[idx].val;
    },
    useCallback: (fn, deps) => React.useMemo(() => fn, deps),
    useEffect: (fn, deps) => {
      const idx = hookIdx++;
      const inst = currentHooks;
      const prev = inst.hooks[idx];
      if (!prev || !deps || !depsEqual(prev.deps, deps)) {
        inst.hooks[idx] = { deps, cleanup: prev?.cleanup };
        pendingEffects.push(() => {
          if (typeof inst.hooks[idx]?.cleanup === 'function') inst.hooks[idx].cleanup();
          inst.hooks[idx].cleanup = fn();
        });
      }
    },
    useId: () => currentHooks.id,
    useSyncExternalStore: (sub, getSnap) => getSnap(),
  };

  function expand(node, pathPrefix = 'root') {
    if (node == null || typeof node !== 'object') return node;
    if (Array.isArray(node)) return node.map((c, i) => expand(c, `${pathPrefix}[${i}]`));
    if (node.type === React.Fragment) return expand(node.props.children, `${pathPrefix}.frag`);
    if (typeof node.type === 'function') {
      if (node.type.prototype && typeof node.type.prototype.render === 'function') {
        const instKey = `${pathPrefix}:${node.type.name || 'cls'}:${node.props?.key ?? ''}`;
        const cmp = new node.type(node.props || {});
        cmp.props = node.props || {};
        cmp.state = cmp.state || {};
        return expand(cmp.render(), instKey);
      }
      const instKey = `${pathPrefix}:${node.type.name || 'fn'}:${node.props?.key ?? ''}`;
      const inst = getInst(instKey);
      const prevHooks = currentHooks;
      const prevIdx = hookIdx;
      const prevPath = currentPath;
      currentHooks = inst;
      hookIdx = 0;
      currentPath = instKey;
      const rendered = node.type(node.props || {});
      currentHooks = prevHooks;
      hookIdx = prevIdx;
      currentPath = prevPath;
      return expand(rendered, instKey);
    }
    return {
      type: node.type,
      props: {
        ...node.props,
        children: (node.props?.children || []).map((c, i) => expand(c, `${pathPrefix}/${typeof c?.type === 'string' ? c.type : i}`)),
      },
    };
  }

  function walk(node, visit) {
    if (node == null) return;
    if (Array.isArray(node)) { for (const c of node) walk(c, visit); return; }
    if (typeof node !== 'object') return;
    visit(node);
    if (node.props?.children) walk(node.props.children, visit);
  }

  function findAll(tree, pred) {
    const out = [];
    walk(tree, (n) => { if (pred(n)) out.push(n); });
    return out;
  }

  function textOf(node) {
    if (node == null || typeof node === 'boolean') return '';
    if (typeof node === 'string' || typeof node === 'number') return String(node);
    if (Array.isArray(node)) return node.map(textOf).join('');
    return textOf(node.props?.children);
  }

  async function renderAndFlush(rootFactory) {
    let dirty = true;
    onStateChange = () => { dirty = true; };
    let tree = null;
    for (let round = 0; round < 12; round++) {
      dirty = false;
      tree = expand(rootFactory(), 'app');
      const effs = pendingEffects.splice(0);
      for (const eff of effs) eff();
      await new Promise((r) => setTimeout(r, 15));
      if (!dirty && pendingEffects.length === 0) break;
    }
    return tree;
  }

  function unmount() {
    for (const inst of instances.values()) {
      for (const h of inst.hooks) {
        if (typeof h?.cleanup === 'function') {
          try { h.cleanup(); } catch {}
        }
      }
    }
    instances.clear();
  }

  return { React, renderAndFlush, findAll, textOf, unmount };
}

test('v3.47 UI slimming: eliminates duplicate workspace card, effort filler note, channel subheading, notify box chrome, and single-bot chevron', async () => {
  const clientPath = path.join(SRC_ROOT, 'plugin', 'package', 'lib', 'client.js');
  const clientSrc = fs.readFileSync(clientPath, 'utf8');

  const harness = createMiniReactTestHarness();
  const prevWin = global.window;
  const prevDoc = global.document;
  const prevMut = global.MutationObserver;
  const prevLS = globalThis.localStorage;
  const styleNodes = [];
  const applyCleanups = [];

  global.document = {
    head: { append: (n) => styleNodes.push(n), appendChild: (n) => styleNodes.push(n) },
    createElement: (tag) => ({ tag, dataset: {}, style: {}, remove() {} }),
    addEventListener() {},
    removeEventListener() {},
    querySelectorAll: () => [],
    visibilityState: 'visible',
  };
  global.MutationObserver = class { observe() {} disconnect() {} };
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  global.window = {
    addEventListener() {},
    removeEventListener() {},
  };

  try {
    let loadedClient;
    global.window.__ModuleLoader__ = {
      load: ({ factory }) => {
        loadedClient = factory((m) => (m === 'react' ? harness.React : {}));
      },
    };
    new Function('window', clientSrc)(global.window);

    let panelFn = null;
    const ws = path.join(os.homedir(), '.dsh', 'line bot');
    const singleBotState = {
      sharedWorkspace: ws,
      defaultSharedWorkspace: ws,
      sharedWorkspaceAvailable: true,
      defaultWorkspaces: { weixin: ws, qq: ws },
      recentWorkspaces: [ws],
      capabilities: { targets: false, modelCatalog: true, presetCatalog: true, reminders: true, reviews: true, backups: true },
      bots: [
        {
          channel: 'weixin',
          botId: 'wx-single',
          alias: '微信机器人',
          accountMasked: '••••0856',
          workspace: ws,
          configuredWorkspace: ws,
          currentSessionId: 'sess-demo',
          model: null,
          effort: null,
          agentPreset: null,
          ownerBound: true,
          enabled: true,
          state: 'connected',
          notifications: { bound: true, enabled: false, quiet: { enabled: false, start: '22:00', end: '08:00' } },
        },
      ],
      reviews: { pendingCount: 0 },
    };

    loadedClient.apply({
      effect: (fn) => {
        const d = fn();
        applyCleanups.push(d);
        return d;
      },
      slots: { inject: (_n, r) => r(), register: (o, fn) => { if (o.name === 'settings.section') panelFn = fn; }, entriesOfSlot: () => [] },
      inject: () => {},
      connection: {
        rpc: {
          call: async (_c, _e, req) => {
            if (req.method === 'status') return { ok: true, value: structuredClone(singleBotState) };
            if (req.method === 'model.catalog') return { ok: true, value: { available: true, groups: [] } };
            if (req.method === 'preset.catalog') return { ok: true, value: { available: true, defaultId: 'standard', items: [] } };
            return { ok: true, value: {} };
          },
        },
      },
      workspaces: { pickDirectory: async () => null },
      uiWorkspace: { openSession() {} },
    });

    const tree = await harness.renderAndFlush(() => panelFn());
    const fullText = harness.textOf(tree);

    // 1. Only ONE workspace path box exists (top shared bar); card body has ZERO duplicate workspace box
    const wsBoxes = harness.findAll(tree, (n) => typeof n.props?.className === 'string' && n.props.className.includes('sjr-workspace-row'));
    assert.equal(wsBoxes.length, 1, 'Expected only one shared workspace box across the whole settings view');

    // 2. Compact session controls live in the footer next to the direct 设置 entry
    const card = harness.findAll(tree, (n) => n.type === 'article' && n.props?.className === 'sjr-card')[0];
    const footer = harness.findAll(card, (n) => n.props?.className === 'sjr-card-footer')[0];
    assert.match(harness.textOf(footer), /打开会话/);
    assert.match(harness.textOf(footer), /切换/);
    assert.match(harness.textOf(footer), /设置/);
    assert.doesNotMatch(harness.textOf(footer), /打开当前会话|切换会话|更多/);

    // 3. No redundant effort filler note & no redundant channel h2 heading & concise shared button
    assert.ok(!fullText.includes('选择具体模型后可调整思考强度'));
    const headings = harness.findAll(tree, (n) => n.type === 'h2' && harness.textOf(n).includes('微信账号'));
    assert.equal(headings.length, 0, 'Duplicate 微信账号 subheading must be removed');
    assert.ok(harness.findAll(tree, (n) => n.type === 'button' && harness.textOf(n) === '修改目录').length === 1);

    // 4. Single bot hides unnecessary collapse chevron
    const expandBtns = harness.findAll(card, (n) => typeof n.props?.className === 'string' && n.props.className.includes('sjr-expand'));
    assert.equal(expandBtns.length, 0, 'Single-bot view must omit collapse chevron');

    // 5. Notification row is borderless hairline style rather than nested gray box
    const css = styleNodes.map((s) => s.textContent || '').join('\n');
    assert.match(css, /\.sjr-notification-row\s*\{[^}]*border-top:1px solid/);
    assert.doesNotMatch(css, /\.sjr-notification-row\s*\{[^}]*border-radius:9px/);
  } finally {
    harness.unmount();
    for (const d of applyCleanups) {
      try { if (typeof d === 'function') d(); } catch {}
    }
    global.window = prevWin;
    global.document = prevDoc;
    global.MutationObserver = prevMut;
    globalThis.localStorage = prevLS;
  }
});
