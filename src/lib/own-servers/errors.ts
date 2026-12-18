/** Why a person's own server could not be used. The screens turn these into plain sentences. */
export type OwnServerProblem =
  | "bad-address"
  | "unreachable"
  /** Harbor Server refuses addresses at home until its owner lists them. */
  | "not-listed"
  | "moved"
  | "wrong-login"
  | "no-permission"
  | "wrong-server"
  | "not-found"
  | "server-error";

export class OwnServerError extends Error {
  readonly problem: OwnServerProblem;
  readonly status?: number;
  /** For "not-listed": what to add to the list. */
  readonly listAs?: string;

  // The message never carries the address, because a feed address can hold a key.
  constructor(problem: OwnServerProblem, status?: number, listAs?: string) {
    super(`Own server request failed: ${problem}${status ? ` (${status})` : ""}`);
    this.name = "OwnServerError";
    this.problem = problem;
    this.status = status;
    this.listAs = listAs;
  }
}

export function problemOf(error: unknown): OwnServerProblem {
  return error instanceof OwnServerError ? error.problem : "server-error";
}

/** A request that got no answer. */
export function errorForFailure(url: string, error: unknown): OwnServerError {
  if (!(error as { blocked?: boolean } | null)?.blocked) return new OwnServerError("unreachable");
  const { hostname, port, protocol } = new URL(url);
  const message = String((error as Error).message);
  if (!message.includes("HARBOR_ALLOW_HOSTS")) return new OwnServerError("unreachable");
  // Another address than the one that was typed: the server sent us there.
  if (!message.startsWith(`${hostname.replace(/^\[|\]$/g, "")} `)) return new OwnServerError("moved");
  return new OwnServerError(
    "not-listed",
    undefined,
    `${hostname}:${port || (protocol === "https:" ? 443 : 80)}`,
  );
}

export function errorForStatus(status: number): OwnServerError {
  if (status === 401) return new OwnServerError("wrong-login", status);
  if (status === 403) return new OwnServerError("no-permission", status);
  if (status === 404 || status === 410) return new OwnServerError("not-found", status);
  if (status >= 300 && status < 400) return new OwnServerError("moved", status);
  return new OwnServerError("server-error", status);
}
