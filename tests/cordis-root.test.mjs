import assert from "node:assert/strict";
import test from "node:test";
import { m6 as createHarness } from "../src/server/harness-core.mjs";

test("Cordis child contexts share one peer per root and release it on disposal", (t) => {
  let created = 0;
  let disposed = 0;
  const cleanup = [];
  t.after(() =>
    cleanup
      .splice(0)
      .reverse()
      .forEach((fn) => fn()),
  );
  function attach(context) {
    createHarness(
      {
        __proto__: context,
        connection: {
          createPeer() {
            created++;
            return {
              dispose() {
                disposed++;
              },
            };
          },
        },
        effect(setup) {
          cleanup.push(setup());
        },
        typertGateway: { async invoke() {}, async *stream() {} },
      },
      process.cwd(),
    );
  }
  const root = {};
  const symbol = Symbol.for("cordis.root");
  const child = {
    [symbol]: root,
    get root() {
      throw new Error("legacy root accessor used on Cordis 4");
    },
  };
  attach(child);
  attach({ [symbol]: root, root: {} });
  assert.equal(created, 1);
  attach({ [symbol]: {} });
  assert.equal(created, 2);
  attach({ root });
  assert.equal(created, 2);
  cleanup
    .splice(0)
    .reverse()
    .forEach((fn) => fn());
  assert.equal(disposed, 2);
  attach({ [symbol]: root });
  assert.equal(created, 3);
});
