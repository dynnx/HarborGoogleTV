import { GITHUB_CLIENT_ID, GITHUB_HOSTS, GITHUB_SCOPE, type GitHubHosts } from "./config";

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export type DeviceCode = {
  deviceCode: string;
  userCode: string;
  intervalMs: number;
  expiresAt: number;
};

export type TokenAnswer =
  | { kind: "token"; token: string }
  | { kind: "wait" }
  | { kind: "slower" }
  | { kind: "expired" }
  | { kind: "denied" };

export type GitHubUser = { login: string; name: string | null; picture: string | null };

/** Why something with GitHub did not go through; the words for it are the screen's business. */
export type CloudTrouble = "signin" | "offline" | "busy" | "damaged" | "failed";

export class CloudError extends Error {
  readonly kind: CloudTrouble;
  /** For "busy": not before this moment. */
  readonly until: number;
  constructor(kind: CloudTrouble, message: string, until = 0) {
    super(message);
    this.name = "CloudError";
    this.kind = kind;
    this.until = until;
  }
}

export type GistFile = { name: string; text: string; stamp: string };
export type Gist = { id: string; files: Map<string, GistFile> };

const GIST_NAME = "Harbor sync";
export const ROSTER_FILE = "harbor-sync.json";
const PAGES_MAX = 30;

type RawFile = {
  filename?: unknown;
  content?: unknown;
  truncated?: unknown;
  raw_url?: unknown;
};
type RawGist = { id?: unknown; updated_at?: unknown; files?: Record<string, RawFile | null> };

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const validId = (id: string): boolean => /^[0-9a-f]{1,64}$/i.test(id);

/** When GitHub wants to be left alone, until when. */
function waitUntil(res: Response, now: number): number {
  const after = Number(res.headers.get("retry-after"));
  if (Number.isFinite(after) && after > 0) return now + Math.min(after, 3600) * 1000;
  if (res.headers.get("x-ratelimit-remaining") === "0") {
    const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
    if (Number.isFinite(reset) && reset > now) return Math.min(reset, now + 3_600_000);
  }
  return res.status === 429 ? now + 60_000 : 0;
}

export class GitHub {
  private readonly send: Fetch;
  private readonly hosts: GitHubHosts;
  /** The last reading of a gist, so one nobody touched costs a question without an answer. */
  private last: { tag: string; gist: Gist } | null = null;

  constructor(send: Fetch, hosts: GitHubHosts = GITHUB_HOSTS) {
    this.send = send;
    this.hosts = hosts;
  }

  private async ask(url: string, init: RequestInit): Promise<Response> {
    try {
      return await this.send(url, { ...init, cache: "no-store", credentials: "omit" });
    } catch {
      throw new CloudError("offline", "GitHub can't be reached");
    }
  }

  private async form(path: string, fields: Record<string, string>) {
    const res = await this.ask(`${this.hosts.web}${path}`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields).toString(),
    });
    const until = waitUntil(res, Date.now());
    if (until && !res.ok) throw new CloudError("busy", "GitHub asks for a break", until);
    try {
      return (await res.json()) as Record<string, unknown>;
    } catch {
      throw new CloudError("failed", `GitHub answered ${res.status}`);
    }
  }

  async start(now = Date.now()): Promise<DeviceCode> {
    const body = await this.form("/login/device/code", {
      client_id: GITHUB_CLIENT_ID,
      scope: GITHUB_SCOPE,
    });
    const deviceCode = text(body.device_code);
    const userCode = text(body.user_code);
    if (!deviceCode || !userCode) throw new CloudError("failed", "GitHub gave no code");
    const interval = Number(body.interval);
    const expires = Number(body.expires_in);
    return {
      deviceCode,
      userCode,
      intervalMs: (Number.isFinite(interval) && interval > 0 ? Math.min(interval, 60) : 5) * 1000,
      expiresAt: now + (Number.isFinite(expires) && expires > 0 ? Math.min(expires, 3600) : 900) * 1000,
    };
  }

  async token(deviceCode: string): Promise<TokenAnswer> {
    const body = await this.form("/login/oauth/access_token", {
      client_id: GITHUB_CLIENT_ID,
      device_code: deviceCode,
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    });
    const token = text(body.access_token);
    if (token) return { kind: "token", token };
    switch (body.error) {
      case "authorization_pending":
        return { kind: "wait" };
      case "slow_down":
        return { kind: "slower" };
      case "expired_token":
      case "incorrect_device_code":
        return { kind: "expired" };
      case "access_denied":
        return { kind: "denied" };
      default:
        throw new CloudError("failed", "GitHub did not finish the sign-in");
    }
  }

  private async api(
    token: string,
    path: string,
    init: RequestInit = {},
    tag?: string,
  ): Promise<Response> {
    const res = await this.ask(`${this.hosts.api}${path}`, {
      ...init,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(tag ? { "If-None-Match": tag } : {}),
      },
    });
    if (res.status === 401) throw new CloudError("signin", "GitHub wants a new sign-in");
    if (res.status === 403 || res.status === 429) {
      const until = waitUntil(res, Date.now());
      if (until) throw new CloudError("busy", "GitHub asks for a break", until);
      // A sign-in that is no longer allowed to keep the sync file.
      throw new CloudError("signin", "GitHub refused this sign-in");
    }
    if (res.status >= 500) throw new CloudError("offline", `GitHub answered ${res.status}`);
    if (!res.ok && res.status !== 404 && res.status !== 304)
      throw new CloudError("failed", `GitHub answered ${res.status}`);
    return res;
  }

  private async json(res: Response): Promise<unknown> {
    try {
      return await res.json();
    } catch {
      throw new CloudError("failed", "GitHub's answer can't be read");
    }
  }

  async user(token: string): Promise<GitHubUser> {
    const body = (await this.json(await this.api(token, "/user"))) as Record<string, unknown>;
    const login = text(body?.login);
    if (!login) throw new CloudError("failed", "GitHub did not say who signed in");
    const picture = text(body.avatar_url);
    return {
      login,
      name: text(body.name) || null,
      picture: picture.startsWith("https://") ? picture : null,
    };
  }

  /** The newest gist that holds Harbor's sync file. */
  async find(token: string): Promise<string | null> {
    let best: { id: string; at: string } | null = null;
    for (let page = 1; page <= PAGES_MAX; page++) {
      const rows = await this.json(await this.api(token, `/gists?per_page=100&page=${page}`));
      if (!Array.isArray(rows)) break;
      for (const row of rows as RawGist[]) {
        const id = text(row?.id);
        const at = text(row?.updated_at);
        if (!validId(id) || !row.files || !(ROSTER_FILE in row.files)) continue;
        if (!best || at > best.at) best = { id, at };
      }
      if (rows.length < 100) break;
    }
    return best?.id ?? null;
  }

  /** Null when it is gone. */
  async read(token: string, id: string): Promise<Gist | null> {
    if (!validId(id)) return null;
    const known = this.last?.gist.id === id ? this.last : null;
    const res = await this.api(token, `/gists/${id}`, {}, known?.tag);
    if (res.status === 304 && known) return known.gist;
    if (res.status === 404) {
      this.last = null;
      return null;
    }
    const gist = await this.unpack((await this.json(res)) as RawGist);
    const tag = res.headers.get("etag");
    this.last = tag ? { tag, gist } : null;
    return gist;
  }

  private async unpack(raw: RawGist): Promise<Gist> {
    const files = new Map<string, GistFile>();
    for (const [name, file] of Object.entries(raw.files ?? {})) {
      if (!file) continue;
      const address = text(file.raw_url);
      const content =
        file.truncated === true ? await this.whole(address) : text(file.content);
      files.set(name, { name, text: content, stamp: address || `${content.length}` });
    }
    return { id: text(raw.id), files };
  }

  /** A large file comes from its own address, which needs no sign-in and gets none. */
  private async whole(address: string): Promise<string> {
    if (!address.startsWith(`${this.hosts.raw}/`))
      throw new CloudError("damaged", "A sync file is kept somewhere unexpected");
    const res = await this.ask(address, { headers: { Accept: "text/plain" } });
    if (!res.ok) throw new CloudError("offline", `GitHub answered ${res.status}`);
    return res.text();
  }

  async create(token: string, files: Record<string, string>): Promise<string> {
    const res = await this.api(token, "/gists", {
      method: "POST",
      body: JSON.stringify({ description: GIST_NAME, public: false, files: contents(files) }),
    });
    const id = text(((await this.json(res)) as RawGist)?.id);
    if (!validId(id)) throw new CloudError("failed", "GitHub did not keep the sync file");
    return id;
  }

  /** False when the gist has gone in the meantime. */
  async write(token: string, id: string, files: Record<string, string>): Promise<boolean> {
    const res = await this.api(token, `/gists/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ files: contents(files) }),
    });
    this.last = null;
    return res.status !== 404;
  }
}

function contents(files: Record<string, string>): Record<string, { content: string }> {
  return Object.fromEntries(Object.entries(files).map(([name, content]) => [name, { content }]));
}
