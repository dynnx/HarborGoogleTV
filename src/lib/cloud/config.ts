/** The GitHub sign-in this app uses. Public by design; a device sign-in has no secret. */
export const GITHUB_CLIENT_ID = "Ov23liXl4XM0sgAVHMhk";
export const GITHUB_SCOPE = "gist";
/** Where someone types the code. */
export const GITHUB_DEVICE_PAGE = "https://github.com/login/device";

export type GitHubHosts = { web: string; api: string; raw: string };

export const GITHUB_HOSTS: GitHubHosts = {
  web: "https://github.com",
  api: "https://api.github.com",
  raw: "https://gist.githubusercontent.com",
};

/** Development only: a pretend GitHub on this computer. */
export function gitHubHosts(): GitHubHosts {
  if (!import.meta.env?.DEV) return GITHUB_HOSTS;
  try {
    const base = localStorage.getItem("harbor.debug.github") ?? "";
    if (/^http:\/\/127\.0\.0\.1:\d+$/.test(base)) return { web: base, api: base, raw: base };
  } catch {
    void 0;
  }
  return GITHUB_HOSTS;
}
