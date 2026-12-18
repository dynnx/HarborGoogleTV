import { assertSafeUrl } from "@/lib/manga/plugins/host-http";
import { safeFetchBase64 } from "@/lib/safe-fetch";
import { SUBTITLE_PUBLIC_NETWORK_HEADER } from "@/lib/subtitles/provider-url";
import { bytesOf, type SiteFetch } from "./http";

/** Public addresses only, one hop at a time, with every response header kept. */
export const nativeSiteFetch: SiteFetch = async (request) => {
  const asked = safeFetchBase64(
    assertSafeUrl(request.url),
    {
      method: request.method,
      headers: { ...request.headers, [SUBTITLE_PUBLIC_NETWORK_HEADER]: "1" },
      body:
        request.bodyBase64 !== undefined
          ? (bytesOf(request.bodyBase64) as BodyInit)
          : request.body,
      redirect: "manual",
      credentials: "omit",
    },
    request.timeoutMs,
    request.maxBytes,
  );
  if (!asked) throw new Error("This needs the Harbor app.");
  const answer = await asked;
  return { status: answer.status, headers: answer.headers, bodyBase64: answer.body };
};
