import { safeFetchBytes } from "@/lib/safe-fetch";

/** Harbor's own name, for catalogues that refuse outdated or made-up browser names. */
export const BOOK_USER_AGENT = "Harbor (eBook reader)";

const MAX_PAGE_BYTES = 16 * 1024 * 1024;

/**
 * Every page, feed and search request of the book section goes through here.
 *
 * A plain text fetch may open the "checking source" window when a site answers with a
 * browser check, and then holds the request for up to 105 seconds. Byte fetches never do:
 * a site that wants a check simply counts as not available, and the search moves on.
 */
export function bookFetch(url: string, init?: RequestInit, timeoutMs = 20_000): Promise<Response> {
  return safeFetchBytes(url, init, timeoutMs, MAX_PAGE_BYTES);
}

/** The biggest book that is opened. A scan full of pictures would use up a TV's memory. */
export const MAX_BOOK_BYTES = 24 * 1024 * 1024;

/**
 * Stops after `ms`, or as soon as `signal` does. The TV's browser is too old for
 * AbortSignal.timeout and AbortSignal.any.
 */
export async function withBookDeadline<T>(
  ms: number,
  signal: AbortSignal | undefined,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const control = new AbortController();
  const stop = () => control.abort();
  if (signal?.aborted) stop();
  signal?.addEventListener("abort", stop);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      stop();
      reject(new Error("The site took too long to answer."));
    }, ms);
  });
  try {
    return await Promise.race([run(control.signal), late]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}
