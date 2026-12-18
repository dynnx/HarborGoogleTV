import { Worker as Thread } from "node:worker_threads";
import { SANDBOX_SOURCE } from "../../src/lib/manga/plugins/sandbox.ts";

// Stands in for the webview's Worker. The script runs in an empty vm context on its own thread: no
// process, require, files or network, and only text crosses over, so no Node object is ever in reach.
const BOOT = `
const vm = require("node:vm");
const { parentPort, workerData } = require("node:worker_threads");
const context = vm.createContext(Object.create(null), { codeGeneration: { strings: true, wasm: workerData.wasm } });
const wire = vm.runInContext(
  "(function (send) { var g = globalThis; g.self = g; g.postMessage = function (m) { var t = JSON.stringify(m); send(t); };" +
  "g.close = function () {}; return function (t) { var h = g.onmessage; if (h) h({ data: JSON.parse(t) }); }; })",
  context,
)((text) => { try { parentPort.postMessage(String(text)); } catch {} });
vm.runInContext(workerData.source, context);
parentPort.on("message", (text) => wire(text));
`;

export class SandboxWorker {
  /** Only formats that run a WebAssembly module need this. */
  static wasm = false;
  constructor() {
    this.thread = new Thread(BOOT, {
      eval: true,
      workerData: { source: SANDBOX_SOURCE, wasm: SandboxWorker.wasm },
      env: {},
      stdin: true,
      resourceLimits: { maxOldGenerationSizeMb: 1024 },
    });
    this.thread.on("message", (text) => this.onmessage?.({ data: JSON.parse(text) }));
    this.thread.on("error", (error) => this.onerror?.(error));
  }
  postMessage(message) {
    this.thread.postMessage(JSON.stringify(message));
  }
  terminate() {
    void this.thread.terminate();
  }
}

export function useSandboxWorker() {
  const before = globalThis.Worker;
  globalThis.Worker = SandboxWorker;
  return () => {
    globalThis.Worker = before;
  };
}
