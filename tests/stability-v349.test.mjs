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

test('v3.49 Claude-native UI: moves add-account below cards, simplifies shared workspace row, and keeps direct footer actions', async () => {
  const clientSrc = fs.readFileSync(path.join(SRC_ROOT, 'plugin', 'package', 'lib', 'client.js'), 'utf8');
  const harness = createMiniReactTestHarness();
  const prevWin = global.window;
  const prevDoc = global.document;
  const prevMut = global.MutationObserver;
  const prevLS = globalThis.localStorage;
  const cleanups = [];

  global.document = {
    head: { append() {}, appendChild() {} },
    createElement: (tag) => ({ tag, dataset: {}, style: {}, remove() {} }),
    addEventListener() {},
    removeEventListener() {},
    querySelectorAll: () => [],
    visibilityState: 'visible',
  };
  global.MutationObserver = class { observe() {} disconnect() {} };
  globalThis.localStorage = { getItem: () => null, setItem() {} };
  global.window = { addEventListener() {}, removeEventListener() {} };

  try {
    let loaded;
    global.window.__ModuleLoader__ = {
      load: ({ factory }) => {
        loaded = factory((m) => (m === 'react' ? harness.React : {}));
      },
    };
    new Function('window', clientSrc)(global.window);

    let panelFn = null;
    const ws = path.join(os.homedir(), '.dsh', 'line bot');
    const state = {
      sharedWorkspace: ws,
      defaultSharedWorkspace: ws,
      sharedWorkspaceAvailable: true,
      defaultWorkspaces: { weixin: ws, qq: ws },
      recentWorkspaces: [ws],
      capabilities: { targets: false, modelCatalog: true, presetCatalog: true, reminders: true },
      bots: [
        {
          channel: 'weixin',
          botId: 'wx1',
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

    loaded.apply({
      effect: (fn) => { const d = fn(); cleanups.push(d); return d; },
      slots: { inject: (_n, r) => r(), register: (o, fn) => { if (o.name === 'settings.section') panelFn = fn; }, entriesOfSlot: () => [] },
      inject() {},
      connection: {
        rpc: {
          call: async (_c, _e, req) => {
            if (req.method === 'status') return { ok: true, value: structuredClone(state) };
            if (req.method === 'model.catalog') return { ok: true, value: { available: true, groups: [] } };
            if (req.method === 'preset.catalog') return { ok: true, value: { available: true, defaultId: 'standard', items: [] } };
            return { ok: true, value: {} };
          },
        },
      },
      workspaces: { pickDirectory: async () => null },
      uiWorkspace: { openSession() {} },
    });

    let tree = await harness.renderAndFlush(() => panelFn());

    // 1. Single-bot idle view has NO top .sjr-page-top floating scan bar; the compact + 添加
    //    entry now sits inline on the channel tab row instead of a separate bottom bar.
    assert.equal(harness.findAll(tree, (n) => n.props?.className === 'sjr-page-top').length, 0);
    const nav = harness.findAll(tree, (n) => n.props?.className === 'sjr-nav')[0];
    const addBtn = harness.findAll(nav, (n) => n.props?.className === 'sjr-add-account-inline')[0];
    assert.ok(addBtn, 'Inline add-account button must render inside .sjr-nav');
    assert.equal(harness.textOf(addBtn), '+ 添加');
    assert.equal(addBtn.props['aria-label'], '扫码接入机器人');
    assert.equal(addBtn.props.title, '添加微信/QQ账号');
    assert.equal(
      harness.findAll(tree, (n) => n.props?.className === 'sjr-add-account-bar').length,
      0,
      'Standalone bottom add-account bar must be removed',
    );

    // 2. Shared workspace row drops verbose "共享工作区 / 微信与 QQ 共用" header and shows concise tooltip
    const wsCopy = harness.findAll(tree, (n) => n.props?.className === 'sjr-workspace-row')[0];
    assert.ok(!harness.textOf(wsCopy).includes('微信与 QQ 共用'));

    // 3. Footer keeps compact direct actions: 打开会话 / 切换 on the left, 设置 on the right.
    //    最近收发 now lives under 设置 -> 记录.
    const card = harness.findAll(tree, (n) => n.type === 'article' && n.props?.className === 'sjr-card')[0];
    const footer = harness.findAll(card, (n) => n.props?.className === 'sjr-card-footer')[0];
    assert.match(harness.textOf(footer), /打开会话/);
    assert.match(harness.textOf(footer), /切换/);
    assert.doesNotMatch(harness.textOf(footer), /最近收发/);
    assert.equal(harness.findAll(card, (n) => n.props?.className === 'sjr-card-tools').length, 0);
    assert.equal(harness.findAll(card, (n) => n.props?.className === 'sjr-more-wrap').length, 0);
    assert.equal(harness.findAll(card, (n) => n.props?.className === 'sjr-card-popover').length, 0);
    assert.equal(harness.findAll(card, (n) => n.type === 'button' && harness.textOf(n).includes('更多')).length, 0);

    const settingsBtn = harness.findAll(footer, (n) => n.type === 'button' && harness.textOf(n) === '设置')[0];
    assert.ok(settingsBtn, '设置 must be a direct footer action');
    settingsBtn.props.onClick();
    tree = await harness.renderAndFlush(() => panelFn());
    assert.match(harness.textOf(tree), /更多设置/);
  } finally {
    harness.unmount();
    for (const d of cleanups) { try { if (typeof d === 'function') d(); } catch {} }
    global.window = prevWin;
    global.document = prevDoc;
    global.MutationObserver = prevMut;
    globalThis.localStorage = prevLS;
  }
});
