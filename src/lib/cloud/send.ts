import { fetch as nativeFetch } from "@tauri-apps/plugin-http";
import type { Fetch } from "./github";
import { GITHUB_HOSTS, gitHubHosts } from "./config";

const LONGEST_MS = 30_000;

const inApp = (): boolean => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
const pretending = (): boolean => gitHubHosts() !== GITHUB_HOSTS;

/** Another way to reach GitHub, for a Harbor that runs on a server. */
let other: Fetch | null = null;
export function sendToGitHubWith(fetcher: Fetch | null): void {
  other = fetcher;
}

/** A plain web page can't sign in: GitHub doesn't let one ask for a code. */
export function canReachGitHub(): boolean {
  return inApp() || other !== null || pretending();
}

/**
 * Straight to GitHub, and only once. safeFetch may ask a second time after a failed try, and a
 * finished sign-in gives its token only to the first who asks; nor may a token pass a proxy.
 */
export const sendToGitHub: Fetch = async (url, init) => {
  const given = { ...init, signal: AbortSignal.timeout(LONGEST_MS) };
  if (pretending()) return window.fetch(url, given);
  if (other) return other(url, given);
  if (inApp()) return nativeFetch(url, given);
  throw new TypeError("GitHub can't be reached from here");
};
