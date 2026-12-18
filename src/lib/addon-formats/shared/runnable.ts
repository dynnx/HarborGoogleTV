import { BARE_PRELUDE } from "./base";

// The names Harbor's own worker hides from a plugin. Hidden here too, so one source behaves the
// same in both places.
const HIDDEN =
  "self, globalThis, window, fetch, XMLHttpRequest, WebSocket, EventSource, importScripts, indexedDB, caches, " +
  "Worker, SharedWorker, BroadcastChannel, MessageChannel, postMessage, close, navigator, location, document, Request, Response";

/** A composed plugin as a whole script that needs one global, `harbor`, and registers itself. */
export const runnable = (composed: string): string =>
  `(function (${HIDDEN}) {\n"use strict";\n${BARE_PRELUDE}\n` +
  composed +
  '\n;if (typeof plugin !== "undefined" && plugin) harbor.register(plugin);\n}).call(undefined);\n';
