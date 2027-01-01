import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(import.meta.dirname, "..");
const SRC_DIRS = [
  path.join(ROOT, "src", "server"),
  path.join(ROOT, "src", "client"),
  path.join(ROOT, "src", "shared"),
].filter((dir) => fs.existsSync(dir));

const KEYWORDS_AND_GLOBALS = new Set([
  // JS keywords / control flow
  "if", "else", "for", "while", "do", "switch", "case", "default", "try", "catch", "finally",
  "return", "throw", "new", "typeof", "void", "delete", "in", "of", "instanceof", "await",
  "yield", "function", "class", "extends", "super", "import", "export", "from", "as", "async",
  "var", "let", "const", "this", "null", "true", "false", "undefined", "with", "debugger",
  // Standard ECMAScript & Web/Node globals
  "Object", "Array", "String", "Number", "Boolean", "Symbol", "BigInt", "Function", "Promise",
  "Map", "Set", "WeakMap", "WeakSet", "RegExp", "Date", "Error", "TypeError", "RangeError",
  "SyntaxError", "ReferenceError", "URIError", "EvalError", "AggregateError", "JSON", "Math",
  "Reflect", "Proxy", "Intl", "ArrayBuffer", "SharedArrayBuffer", "DataView", "Uint8Array",
  "Int8Array", "Uint16Array", "Int16Array", "Uint32Array", "Int32Array", "Float32Array",
  "Float64Array", "BigInt64Array", "BigUint64Array", "Uint8ClampedArray", "Buffer", "URL",
  "URLSearchParams", "TextEncoder", "TextDecoder", "AbortController", "AbortSignal",
  "Event", "EventTarget", "CustomEvent", "MessageChannel", "MessagePort", "ReadableStream",
  "WritableStream", "TransformStream", "Headers", "Request", "Response", "FormData", "Blob",
  "File", "FileReader", "DOMParser", "MutationObserver", "ResizeObserver", "IntersectionObserver",
  "WebSocket", "fetch", "setTimeout", "clearTimeout", "setInterval", "clearInterval",
  "setImmediate", "clearImmediate", "queueMicrotask", "requestAnimationFrame",
  "cancelAnimationFrame", "atob", "btoa", "structuredClone", "parseInt", "parseFloat",
  "isNaN", "isFinite", "encodeURI", "decodeURI", "encodeURIComponent", "decodeURIComponent",
  "escape", "unescape", "eval", "console", "process", "globalThis", "window", "document",
  "navigator", "location", "history", "localStorage", "sessionStorage", "performance",
  "crypto", "require", "module", "exports", "Infinity", "NaN", "getComputedStyle",
  "matchMedia", "confirm", "alert", "prompt", "createImageBitmap", "Node", "Element",
  "HTMLElement", "DocumentFragment", "ShadowRoot", "CSS", "DOMException", "constructor", "getDerivedStateFromError",
]);

function stripLiteralsAndComments(src) {
  let out = "";
  let i = 0;
  const len = src.length;
  while (i < len) {
    const ch = src[i];
    const next = src[i + 1];
    // Line comment
    if (ch === "/" && next === "/") {
      while (i < len && src[i] !== "\n") {
        out += " ";
        i++;
      }
      continue;
    }
    // Block comment
    if (ch === "/" && next === "*") {
      out += "  ";
      i += 2;
      while (i < len && !(src[i] === "*" && src[i + 1] === "/")) {
        out += src[i] === "\n" ? "\n" : " ";
        i++;
      }
      if (i < len) {
        out += "  ";
        i += 2;
      }
      continue;
    }
    // Single/double quoted string
    if (ch === "'" || ch === '"') {
      const q = ch;
      out += " ";
      i++;
      while (i < len) {
        if (src[i] === "\\") {
          out += src[i + 1] === "\n" ? " \n" : "  ";
          i += 2;
          continue;
        }
        if (src[i] === q) {
          out += " ";
          i++;
          break;
        }
        out += src[i] === "\n" ? "\n" : " ";
        i++;
      }
      continue;
    }
    // Template literal (preserve ${...} expressions!)
    if (ch === "`") {
      out += " ";
      i++;
      while (i < len) {
        if (src[i] === "\\") {
          out += src[i + 1] === "\n" ? " \n" : "  ";
          i += 2;
          continue;
        }
        if (src[i] === "`") {
          out += " ";
          i++;
          break;
        }
        if (src[i] === "$" && src[i + 1] === "{") {
          out += "  ";
          i += 2;
          let depth = 1;
          while (i < len && depth > 0) {
            if (src[i] === "{") depth++;
            else if (src[i] === "}") depth--;
            if (depth === 0) {
              out += " ";
              i++;
              break;
            }
            if (src[i] === "'" || src[i] === '"') {
              const q = src[i];
              out += " ";
              i++;
              while (i < len) {
                if (src[i] === "\\") {
                  out += "  ";
                  i += 2;
                  continue;
                }
                if (src[i] === q) {
                  out += " ";
                  i++;
                  break;
                }
                out += src[i] === "\n" ? "\n" : " ";
                i++;
              }
              continue;
            }
            out += src[i];
            i++;
          }
          continue;
        }
        out += src[i] === "\n" ? "\n" : " ";
        i++;
      }
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function collectDeclared(clean) {
  const declared = new Set();
  // Imports
  for (const m of clean.matchAll(/\bimport\s+([\s\S]*?)\s+from\s+/g)) {
    const clause = m[1];
    for (const id of clause.matchAll(/(?:\bas\s+)?([A-Za-z_$][A-Za-z0-9_$]*)/g)) {
      if (id[1] !== "as" && id[1] !== "type") declared.add(id[1]);
    }
  }
  // Named declarations: function, class, var/let/const
  for (const m of clean.matchAll(/\b(?:function\*?|class)\s+([A-Za-z_$][A-Za-z0-9_$]*)/g)) {
    declared.add(m[1]);
  }
  // All identifiers appearing before `=` or `:` in parameter/destructuring/var positions
  for (const m of clean.matchAll(/\b(?:var|let|const)\s+([A-Za-z_$][A-Za-z0-9_$]*)/g)) {
    declared.add(m[1]);
  }
  // Collect identifiers inside balanced function/arrow/destructured parameter lists
  const addBindingNames = (text) => {
    for (const id of text.matchAll(/(?<![.#\w$])([A-Za-z_$][A-Za-z0-9_$]*)/g)) {
      const tok = id[1];
      if (!KEYWORDS_AND_GLOBALS.has(tok)) declared.add(tok);
    }
  };
  for (const m of clean.matchAll(/\(([^()]*)\)\s*=>/g)) {
    addBindingNames(m[1]);
  }
  for (const m of clean.matchAll(/(?:function\*?\s+[A-Za-z_$][A-Za-z0-9_$]*|function\*?)\s*\(([\s\S]*?)\)\s*\{/g)) {
    if (m[1].length < 400) addBindingNames(m[1]);
  }
  for (const m of clean.matchAll(/^[ \t]*(?:async[ \t]+|static[ \t]+|#)?([A-Za-z_$][A-Za-z0-9_$]*)[ \t]*\(([^()]*)\)[ \t]*\{/gm)) {
    if (!KEYWORDS_AND_GLOBALS.has(m[1]) && m[2].length < 400) addBindingNames(m[2]);
  }
  // Broad collection for single-file destructured/comma-separated bindings & function params
  for (const m of clean.matchAll(/(?:^|[,\s{([;])([A-Za-z_$][A-Za-z0-9_$]*)\s*(?=[=,:)\]}])/g)) {
    const pos = m.index + m[0].length;
    const nextChar = clean[pos];
    // Do not treat bare call arguments like `foo(bar)` as declarations unless part of a binding header
    if (nextChar === ")" || nextChar === ",") {
      const lookBefore = clean.slice(Math.max(0, m.index - 40), m.index + 1);
      const inDeclContext = /\b(?:function\*?|var|let|const|catch|for)\b|\basync\b|=>/.test(lookBefore);
      const lineStart = clean.lastIndexOf("\n", m.index);
      const sameLineBefore = clean.slice(lineStart + 1, m.index + 1);
      const inDestruct = /^\s*(?:var|let|const|\{|\[)/.test(sameLineBefore);
      if (!inDeclContext && !inDestruct) continue;
    }
    declared.add(m[1]);
  }
  // Rest params only (exclude spread call arguments like `...a4(...)` or `...arr`)
  for (const m of clean.matchAll(/\.\.\.\s*([A-Za-z_$][A-Za-z0-9_$]*)(?!\s*\()/g)) {
    const after = clean.slice(m.index + m[0].length).trimStart();
    if (after.startsWith(")") || after.startsWith("]") || after.startsWith("}")) {
      const lineStart = clean.lastIndexOf("\n", m.index);
      const beforeOnLine = clean.slice(lineStart + 1, m.index);
      if (/\b(?:function\*?|var|let|const)\b|\(|^[\s{[]*$/.test(beforeOnLine) && !/\b(?:return|push|concat|Math\.|new)\b/.test(beforeOnLine)) {
        declared.add(m[1]);
      }
    }
  }
  for (const m of clean.matchAll(/\bcatch\s*\(\s*([A-Za-z_$][A-Za-z0-9_$]*)/g)) {
    declared.add(m[1]);
  }
  // Arrow single param
  for (const m of clean.matchAll(/(?:^|[,\s(;=])([A-Za-z_$][A-Za-z0-9_$]*)\s*=>/g)) {
    declared.add(m[1]);
  }
  return declared;
}

export function checkSource(raw, fileLabel = "<input>") {
  const clean = stripLiteralsAndComments(raw);
  const declared = collectDeclared(clean);
  const lines = clean.split("\n");
  const found = [];

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    // Find bare calls: ident( and spread calls ...ident(, while skipping .ident(, ?.ident(, #ident(
    for (const m of line.matchAll(/(?<![#\w$])([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) {
      const name = m[1];
      if (KEYWORDS_AND_GLOBALS.has(name) || declared.has(name)) continue;
      const beforeRaw = line.slice(0, m.index);
      // Skip member access `.foo(` and optional chaining `?.foo(`, but ALLOW spread calls `...foo(`
      if (beforeRaw.endsWith(".") && !beforeRaw.endsWith("...")) continue;
      const before = beforeRaw.trimEnd();
      if (before.endsWith("?.") || before.endsWith("#")) continue;
      if (before.endsWith(".") && !before.endsWith("...")) continue;
      if (before.endsWith("function") || before.endsWith("function*") || before.endsWith("class")) continue;
      if (before.endsWith("async") || before.endsWith("get") || before.endsWith("set")) continue;
      // Ignore class method definitions like `  foo(x) {`
      const afterParen = line.slice(m.index + m[0].length);
      if (/^[^;]*\)\s*\{/.test(afterParen) && /^\s*(?:async\s+|static\s+|#\s*)?$/.test(before)) continue;
      // Ignore multi-line class/object method headers starting with `  name({`
      if (/^\s*(?:async\s+|static\s+)?$/.test(before) && /^\s*\{\s*$/.test(afterParen)) continue;
      // Ignore object method definitions preceded by `{` or `,`
      if (/(?:^|[{,;])\s*$/.test(before) && /\)\s*\{/.test(afterParen)) continue;
      // Ignore regex literal fragments starting with /
      if (/\/[^/\s]*$/.test(before) && !/\/\/|\/\*$/.test(before)) continue;
      found.push(`${fileLabel}:${lineIdx + 1}: undeclared call ${name}()`);
    }
  }
  return found;
}

const isCli =
  typeof process.argv[1] === "string" &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isCli) {
  const files = [];
  for (const dir of SRC_DIRS) {
    for (const name of fs.readdirSync(dir)) {
      if (name.endsWith(".js") || name.endsWith(".mjs")) {
        files.push(path.join(dir, name));
      }
    }
  }

  const violations = [];
  for (const file of files) {
    const rel = path.relative(ROOT, file).replaceAll("\\", "/");
    const raw = fs.readFileSync(file, "utf8");
    violations.push(...checkSource(raw, rel));
  }

  if (violations.length > 0) {
    console.error(`[check-undef] Found ${violations.length} potential undeclared call(s):`);
    for (const v of violations) console.error("  " + v);
    process.exit(1);
  }
  console.log(`[check-undef] OK (${files.length} source files verified)`);
}
