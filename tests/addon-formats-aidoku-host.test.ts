import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { strToU8, zipSync } from "fflate";
import { buildAidokuHost } from "../scripts/build-addon-formats.mjs";
import { Writer } from "../src/lib/addon-formats/aidoku/runtime/postcard.ts";
import { bareContext, inBareContext } from "./addon-formats-harness.ts";
import { aidokuModule, SOURCE_JSON } from "./fixtures/aidoku-module.ts";

const context = bareContext();
vm.runInContext(await buildAidokuHost(), context);
const host = vm.runInContext("HarborAidokuHost", context);

const aix = (wasm = aidokuModule()) =>
  Buffer.from(
    zipSync({
      "Payload/source.json": strToU8(JSON.stringify(SOURCE_JSON)),
      "Payload/main.wasm": wasm,
    }),
  ).toString("base64");

/**
 * The part of WebAssembly that aidoku/README.md promises, and nothing else, as a native interpreter
 * would offer it: plain objects, no promises, and a new ArrayBuffer each time memory is asked for.
 */
function interpreter() {
  const real = new WeakMap<object, WebAssembly.Module>();
  const only = (name: string, members: object) =>
    new Proxy(members, {
      get(target, key) {
        if (!(key in target)) throw new Error(`${name}.${String(key)} is not promised`);
        return (target as Record<PropertyKey, unknown>)[key];
      },
    });
  const copy = (value: unknown) => JSON.parse(JSON.stringify(value));
  const Module = Object.assign(
    function (bytes: Uint8Array) {
      const module = {};
      real.set(module, new WebAssembly.Module(Uint8Array.from(bytes)));
      return module;
    },
    {
      imports: (m: object) => copy(WebAssembly.Module.imports(real.get(m)!)),
      exports: (m: object) => copy(WebAssembly.Module.exports(real.get(m)!)),
    },
  );
  const Instance = function (m: object, imports: WebAssembly.Imports) {
    const { exports } = new WebAssembly.Instance(real.get(m)!, imports);
    const memory = exports.memory as WebAssembly.Memory;
    const functions = Object.entries(exports).filter(([, v]) => typeof v === "function");
    // Memory always moves by one page here, so a buffer that was kept is found out.
    const moving = {
      get buffer() {
        return (memory.grow(1), memory.buffer);
      },
    };
    return { exports: { ...Object.fromEntries(functions), memory: only("memory", moving) } };
  };
  return only("WebAssembly", { Module, Instance });
}

const search = new Writer()
  .list(["one"], (w, key) => {
    w.text(key).text("Title one").byte(0).byte(0).byte(0).byte(0).byte(0).byte(0);
    w.u32(1).u32(1).u32(0).u32(0).byte(0).byte(0);
  })
  .bool(false)
  .done();

test("a source runs with only the promised part of WebAssembly", async () => {
  const { source, problem } = JSON.parse(host.open(aix()));
  assert.equal(problem, null);
  assert.equal(source.info.name, "Comics");
  assert.equal(JSON.parse(host.fields(JSON.stringify(source)))[0].key, "languages");
  const script = host.compose(JSON.stringify(source), JSON.stringify({ id: "c", name: "Comics" }));
  const box = inBareContext(script, () => ({ body: Buffer.from(search) }), {
    sleep: true,
    globals: { WebAssembly: interpreter() },
  });
  assert.deepEqual(await box.call("check"), { tags: false });
  assert.equal((await box.call("search", "x", 0))[0].title, "Title one");
  assert.equal(box.asked.length, 1);
});

test("a list is read as text, and a damaged file is refused", () => {
  const list = {
    name: "L",
    sources: [{ id: "a", name: "A", version: 1, downloadURL: "a.aix", languages: ["en"] }],
  };
  const url = "https://x.test/index.json";
  assert.equal(
    JSON.parse(host.parseListing(JSON.stringify(list), url))[0].codeUrl,
    "https://x.test/a.aix",
  );
  assert.equal(host.parseListing("<html>", url), "[]");
  assert.throws(() => host.open(aix().slice(0, 200)), /damaged|isn't/);
});

test("the README names what the file offers", () => {
  const readme = readFileSync(
    new URL("../src/lib/addon-formats/aidoku/README.md", import.meta.url),
    "utf8",
  );
  for (const name of Object.keys(host))
    assert.ok(readme.includes(`HarborAidokuHost.${name}`), name);
});
