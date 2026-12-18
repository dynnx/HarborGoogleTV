// A few sources unpack their page lists by running a script they found on the site. It runs here,
// already inside the plugin sandbox, against a stand-in for the global object so that it can't
// see the worker's own names.

export type ScriptContext = { run: (code: string) => unknown; read: (name: string) => unknown };

const HIDDEN = new Set(
  (
    "self window globalThis document location navigator postMessage close harbor fetch XMLHttpRequest " +
    "WebSocket Worker importScripts onmessage onerror addEventListener removeEventListener " +
    "dispatchEvent performance process require module exports Deno Bun"
  ).split(" "),
);

const DECLARED = /\b(?:var|let|const|function\*?|class)\s+([A-Za-z_$][\w$]*)/g;

export function createScriptContext(): ScriptContext {
  const names: Record<string, unknown> = Object.create(null);
  const scope = new Proxy(names, {
    has: (target, key) => typeof key === "string" && (key in target || HIDDEN.has(key)),
    get: (target, key) => (typeof key === "string" ? target[key] : undefined),
  });
  // Not strict on purpose: "with" is what puts the stand-in in front of the real globals.
  const evaluate = new Function(
    "scope",
    "code",
    "declared",
    "keep",
    "with (scope) { var __answer = eval(code); declared.forEach(function (name) { try { keep(name, eval(name)); } catch (e) {} }); return __answer; }",
  ) as (s: unknown, c: string, d: string[], k: (name: string, value: unknown) => void) => unknown;
  return {
    run: (code) => {
      const declared = [...new Set(Array.from(code.matchAll(DECLARED), (m) => m[1]!))].slice(
        0,
        5_000,
      );
      return evaluate(scope, code, declared, (name, value) => {
        if (!HIDDEN.has(name)) names[name] = value;
      });
    },
    read: (name) => names[name],
  };
}
