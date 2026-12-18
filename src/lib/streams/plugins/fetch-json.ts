import { safeFetch } from "@/lib/safe-fetch";
import { assertSafeUrl } from "@/lib/manga/plugins/host-http";
import { PluginError } from "./types";

const FETCH_TIMEOUT = 20_000;

export async function fetchRepoJson(url: string): Promise<unknown> {
  const target = assertSafeUrl(url);
  let res: Response;
  try {
    res = await safeFetch(target, { signal: AbortSignal.timeout(FETCH_TIMEOUT) });
  } catch {
    throw new PluginError("no-answer");
  }
  if (!res.ok) throw new PluginError("no-answer", `HTTP ${res.status}`);
  try {
    return JSON.parse(await res.text());
  } catch {
    throw new PluginError("not-a-repo");
  }
}
