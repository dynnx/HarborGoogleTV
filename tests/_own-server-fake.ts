import http from "node:http";
import type { AddressInfo } from "node:net";
import { after } from "node:test";

export type Seen = {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: http.IncomingHttpHeaders;
  body: any;
};
export type Answer = {
  status?: number;
  json?: unknown;
  text?: string;
  bytes?: Uint8Array;
  type?: string;
  headers?: Record<string, string>;
};

/** A small real HTTP server on this computer, answering the way the programs' API docs say. */
export async function fakeServer(answer: (seen: Seen) => Answer | undefined) {
  const requests: Seen[] = [];
  const server = http.createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      const url = new URL(request.url!, "http://fake");
      const raw = Buffer.concat(chunks).toString();
      const seen: Seen = {
        method: request.method!,
        path: url.pathname,
        query: url.searchParams,
        headers: request.headers,
        body: raw ? JSON.parse(raw) : undefined,
      };
      requests.push(seen);
      const got = answer(seen) ?? { status: 404, text: "Not Found", type: "text/plain" };
      const body = got.bytes ?? (got.json === undefined ? (got.text ?? "") : JSON.stringify(got.json));
      response.writeHead(got.status ?? 200, {
        "Content-Type": got.type ?? (got.json === undefined ? "text/html" : "application/json"),
        ...got.headers,
      });
      response.end(request.method === "HEAD" ? undefined : body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const stop = () =>
    new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    });
  after(stop);
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    requests,
    stop,
    count: (path: string) => requests.filter((request) => request.path === path).length,
  };
}

export const problem = (name: string) => (error: unknown) =>
  (error as { problem?: string }).problem === name;

/** Everything in plain storage except the entries that only exist because tests run off the app. */
export function plainStorage(): string {
  const all: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)!;
    if (!key.startsWith("harbor.own-server.token.v1")) all.push(`${key}=${localStorage.getItem(key)}`);
  }
  return all.join("\n");
}
