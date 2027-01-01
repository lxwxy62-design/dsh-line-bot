import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const SRC_ROOT = path.resolve(import.meta.dirname, '..');

test('v3.48 UI redesign: adopts soft borderless surfaces, flat controls, and eliminates nested hard boxes', () => {
  const clientPath = path.join(SRC_ROOT, 'plugin', 'package', 'lib', 'client.js');
  const clientSrc = fs.readFileSync(clientPath, 'utf8');

  let loadedClient;
  const styleNodes = [];
  const cleanups = [];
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
    new Function('window', clientSrc)({
      __ModuleLoader__: {
        load: ({ factory }) => {
          loadedClient = factory(() => ({
            Component: class {},
            createElement: () => null,
            useSyncExternalStore: () => new Map(),
          }));
        },
      },
    });
    loadedClient.apply({
      effect: (fn) => {
        const d = fn();
        cleanups.push(d);
        return d;
      },
      slots: { inject: (_n, r) => r(), register() {}, entriesOfSlot: () => [] },
      inject() {},
      connection: { rpc: { call: async () => ({ ok: true, value: {} }) } },
      workspaces: { pickDirectory: async () => null },
      uiWorkspace: { openSession() {} },
    });

    const css = styleNodes.map((n) => n.textContent || '').join('\n');

    // Workspace bar is a borderless flat divider row rather than a framed gray box
    assert.match(css, /\.sjr-workspace-row\s*\{[^}]*border:0;[^}]*background:transparent/);

    // Main card uses crisp clean var(--sj-bg) surface + 16px token radius + visible overflow
    assert.match(css, /\.sjr-card\s*\{[^}]*border-radius:var\(--sj-r-xl\);[^}]*background:var\(--sj-bg\)[^}]*overflow:visible/);

    // Brand avatars, status text, badges, and strips remove redundant 1px borders;
    // the resting quiet chip keeps a crisp hairline (amber only while pressed).
    assert.match(css, /\.sjr-avatar\.weixin[^}]*border:0/);
    assert.match(css, /\.sjr-avatar\.qq[^}]*border:0/);
    assert.match(css, /\.sjr-quiet-chip\s*\{[^}]*border:1px solid color-mix\(in srgb,var\(--sj-control-line\) 75%,transparent\);[^}]*background:transparent/);
    assert.match(css, /\.sjr-session-badge\.auto\s*\{[^}]*color:var\(--sj-muted\)/);
    assert.match(css, /\.sjr-task-strip\s*\{[^}]*border:0;/);
    assert.match(css, /\.sjr-ping-strip\s*\{[^}]*border:0;/);
    assert.match(css, /\.sjr-confirm-bar\s*\{[^}]*border:0;/);
    // Footer entries are now direct actions; the old 更多 popover surface is gone.
    assert.doesNotMatch(css, /\.sjr-card-popover\s*\{[^}]*position:absolute/);
    assert.match(css, /\.sjr-channel-tabs\s*\{[^}]*border-radius:var\(--sj-r-md\)/);
    assert.match(css, /\.sjr-nav-button\s*\{[^}]*border-radius:7px/);

    // Minimum font-size stays >= 12px including version and count labels.
    const smallFonts = [...css.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].filter((m) => parseFloat(m[1]) < 12);
    assert.deepEqual([...new Set(smallFonts.map((m) => m[1]))], []);
    assert.match(css, /\.sjr-brand-version\s*\{[^}]*font-size:12px/);
    assert.match(css, /\.sjr-nav-count\s*\{[^}]*font-size:12px/);
    assert.match(css, /\.sjr-nav-count[^{]*\{[^}]*tabular-nums/);
    assert.match(css, /\.sjr-health strong\s*\{[^}]*font-size:12px/);
    assert.equal([...css.matchAll(/outline\s*:\s*none/g)].length, 0);
  } finally {
    for (const d of cleanups) {
      try { if (typeof d === 'function') d(); } catch {}
    }
    global.document = prevDoc;
    global.MutationObserver = prevMut;
  }
});
