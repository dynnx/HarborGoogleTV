import { makeAudiobookshelfClient, signInToAudiobookshelf } from "./audiobookshelf";
import { OwnServerError, type OwnServerProblem } from "./errors";
import { makeKavitaClient } from "./kavita";
import type { ServerLogin } from "./link";
import { makeKomgaClient } from "./komga";
import { makeOpdsClient } from "./opds";
import {
  ownServerFromDraft,
  saveOwnServer,
  type OwnServer,
  type OwnServerAuth,
  type OwnServerDraft,
  type OwnServerKind,
} from "./store";

export const OWN_SERVER_NAMES: Record<OwnServerKind, string> = {
  komga: "Komga",
  kavita: "Kavita",
  opds: "OPDS",
  audiobookshelf: "Audiobookshelf",
};

/** A server that answered and let the person in, ready to be saved. */
export type TestedServer = {
  server: OwnServer;
  secret: string | null;
  addressKey?: string;
  /** The password an Audiobookshelf token came from, for the person's other devices. */
  login?: ServerLogin;
};

/** Tries what was typed in a form. Nothing is saved, so a failed test leaves the old one as it was. */
export async function testOwnServer(
  draft: OwnServerDraft,
  existingId?: string,
): Promise<TestedServer> {
  const read = ownServerFromDraft(draft, existingId);
  const { server, addressKey } = read;
  let { secret } = read;
  if (server.kind === "audiobookshelf") {
    let login: ServerLogin | undefined;
    if (server.auth === "password" && secret) {
      login = { username: server.username ?? "", password: secret, key: "", usesKey: false };
      secret = await signInToAudiobookshelf(server.baseUrl, server.username ?? "", secret);
      delete server.username;
    }
    server.auth = "key";
    if (!secret) throw new OwnServerError("wrong-login");
    await makeAudiobookshelfClient(server, {
      secret: () => secret,
      save: (next) => (secret = next),
    }).test();
    return { server, secret, ...(login ? { login } : {}) };
  }
  if (server.kind === "opds") {
    const baseUrl = await makeOpdsClient(server, { secret: () => secret, addressKey }).test();
    return { server: { ...server, baseUrl }, secret, addressKey };
  }
  if (!secret) throw new OwnServerError("wrong-login");
  const held = secret;
  const make = server.kind === "komga" ? makeKomgaClient : makeKavitaClient;
  await make(server, () => held).test();
  return { server, secret };
}

export function saveTestedServer({ server, secret, addressKey, login }: TestedServer): OwnServer {
  saveOwnServer(server, secret, addressKey, login);
  return server;
}

/** What problemText() leaves open. */
export const problemValues = (error: unknown, kind: OwnServerKind): Record<string, string> => ({
  name: OWN_SERVER_NAMES[kind],
  address: (error instanceof OwnServerError && error.listAs) || "",
});

/** The plain sentence for a problem, as a key for t(), filled in with problemValues(). */
export function problemText(
  problem: OwnServerProblem,
  kind: OwnServerKind,
  auth: OwnServerAuth | "saved",
): string {
  switch (problem) {
    case "bad-address":
      return "That address does not look right. It should start with http:// or https://";
    case "unreachable":
      return "Could not reach this server. Check the address and that the server is on.";
    case "not-listed":
      return "To use a server in your home, add {address} to HARBOR_ALLOW_HOSTS in the settings of Harbor Server and restart it.";
    case "moved":
      return "This address sends Harbor somewhere else. Use the address your browser ends up on.";
    case "wrong-login":
      if (auth === "none") return "This server asks for a username and password";
      if (auth === "saved") return "Your sign-in has ended. Sign in again in Settings.";
      return auth === "key" ? "The server did not accept that key" : "Wrong username or password";
    case "no-permission":
      return "This account is not allowed to do that. Ask whoever runs the server.";
    case "wrong-server":
      return kind === "opds"
        ? "There is no book or comic feed at this address"
        : "Something answered at this address, but it is not {name}";
    case "not-found":
      return "Nothing was found at this address";
    default:
      return "The server answered with an error. Try again in a moment.";
  }
}
