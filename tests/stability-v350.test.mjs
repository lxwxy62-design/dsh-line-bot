import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const SRC_ROOT = path.resolve(import.meta.dirname, '..');

test('v3.50 unified design system: all sub-views (scan, empty, reminders, operations, details) share identical 16px card surfaces', () => {
  const clientSrc = fs.readFileSync(path.join(SRC_ROOT, 'plugin', 'package', 'lib', 'client.js'), 'utf8');
  const cleanups = [];
  const styleNodes = [];
  const prevDoc = global.document;
  const prevMut = global.MutationObserver;
  global.document = {
    documentElement: {},
    head: { append: (n) => styleNodes.push(n), appendChild: (n) => styleNodes.push(n) },
    createElement: (tag) => ({ tag, dataset: {}, style: {}, remove() {} }),
    addEventListener() {},
    removeEventListener() {},
    querySelectorAll: () => [],
    visibilityState: 'hidden',
  };
  global.MutationObserver = class { observe() {} disconnect() {} };

  try {
    let loaded;
    new Function('window', clientSrc)({
      __ModuleLoader__: {
        load: ({ factory }) => {
          loaded = factory(() => ({
            Component: class {},
            createElement: () => null,
            useSyncExternalStore: () => new Map(),
          }));
        },
      },
    });
    loaded.apply({
      effect: (fn) => { const d = fn(); cleanups.push(d); return d; },
      slots: { inject: (_n, r) => r(), register() {}, entriesOfSlot: () => [] },
      inject() {},
      connection: { rpc: { call: async () => ({ ok: true, value: {} }) } },
      workspaces: { pickDirectory: async () => null },
      uiWorkspace: { openSession() {} },
    });

    const css = styleNodes.map((n) => n.textContent || '').join('\n');

    // Every top-level surface (main card, scan card, manual credentials, empty state, route card, reminder composer & list, details/ops settings panel) uses identical 16px + var(--sj-bg) card language
    for (const selectorRegex of [
      /\.sjr-card\s*\{[^}]*border-radius:var\(--sj-r-xl\);[^}]*background:var\(--sj-bg\)/,
      /\.sjr-scan\s*\{[^}]*border-radius:var\(--sj-r-xl\);[^}]*background:var\(--sj-bg\)/,
      /\.sjr-manual-credentials\s*\{[^}]*border-radius:var\(--sj-r-xl\);[^}]*background:var\(--sj-bg\)/,
      /\.sjr-empty\s*\{[^}]*border-radius:var\(--sj-r-xl\);[^}]*background:var\(--sj-bg\)/,
      /\.sjr-route\s*\{[^}]*border-radius:var\(--sj-r-xl\);[^}]*background:var\(--sj-bg\)/,
      /\.sjr-reminder-composer\s*\{[^}]*border-radius:var\(--sj-r-xl\);[^}]*background:var\(--sj-bg\)/,
      /\.sjr-reminder-list\s*\{[^}]*border-radius:var\(--sj-r-xl\);[^}]*background:var\(--sj-bg\)/,
      /\.sjr-settings-panel:not\(:has\(>\.sjr-route\)\)\s*\{[^}]*border-radius:var\(--sj-r-xl\);[^}]*background:var\(--sj-bg\)/,
    ]) {
      assert.match(css, selectorRegex, `Expected unified white-card surface for ${selectorRegex}`);
    }

    // Check chips & secondary strips use uniform translucent styling cleanly
    assert.match(css, /\.sjr-preset-chip\s*\{[^}]*border-radius:8px/);
    assert.match(css, /\.sjr-preview\s*\{[^}]*border-radius:var\(--sj-r-md\)/);

    // v3.51 alignment & copy polish + v3.53 dynamic theme linkage & lag fixes
    assert.equal(clientSrc.includes('微信与 QQ 共用'), false);
    assert.match(css, /\.sjr-workspace-row\s*\{[^}]*padding:2px 0 12px/);
    assert.match(css, /\.sjr-notification-row\s*\{[^}]*padding:10px 0 2px/);
    assert.match(css, /\.sjr-notify-copy\s*\{[^}]*align-items:center/);
    assert.match(css, /\.sjr-field-grid\s*\{[^}]*align-items:start/);
    assert.match(css, /\.sjr-card-footer \.sjr-link\s*\{[^}]*min-height:30px/);
    assert.match(css, /\.sjr-page\s*\{[^}]*--sj-bg:var\(--dsw-alias-bg-layer-1,#ffffff\)/);
    assert.match(css, /body\[data-dsh-ui-claude\] \.sjr-page\s*\{[^}]*--sj-bg:var\(--dsh-claude-card/);
    assert.match(css, /body\[data-dsh-ui-claude\] \.sjr-page\s*\{[^}]*--sj-blue:var\(--dsh-claude-accent/);
    assert.match(css, /body\[data-dsh-ui-claude\]\[data-we-wallpaper\] \.sjr-page\s*\{/);
    assert.equal(clientSrc.includes('data-pane="conversation"'), true);
  } finally {
    for (const d of cleanups) { try { if (typeof d === 'function') d(); } catch {} }
    global.document = prevDoc;
    global.MutationObserver = prevMut;
  }
});
