import type { Meta } from "./cinemeta";
import type { Stream } from "./streams/types";

const ERROR_MARK_RX = /^\s*\[(?:❌|⚠️?|🚫)\]/u;
const ERROR_TEXT_RX = /^\s*(?:HTTP |Error:? )?[45]\d\d\s*[-:–]\s*\p{L}/iu;

/** AIOStreams answers a failed addon with a made-up title ("[❌] Name", "404 - Not Found"). */
export function isErrorMeta(meta: Partial<Meta> | null | undefined): boolean {
  if (!meta) return false;
  if (typeof meta.id === "string" && /^aiostreamserror/i.test(meta.id)) return true;
  if (typeof meta.name === "string" && ERROR_MARK_RX.test(meta.name)) return true;
  if (meta.videos?.length || meta.releaseInfo || typeof meta.description !== "string") return false;
  return meta.description.length < 200 && ERROR_TEXT_RX.test(meta.description);
}

export function withoutErrorMetas(metas: Meta[]): Meta[] {
  return metas.some(isErrorMeta) ? metas.filter((m) => !isErrorMeta(m)) : metas;
}

type StreamRow = Partial<Stream> & { streamData?: { type?: unknown } | null };

function hasMedia(row: StreamRow): boolean {
  return Boolean(row.url || row.infoHash || row.ytId || row.nzbUrl);
}

/** The same failure as a stream row: it only links to the addon's project page. */
export function isErrorStream(row: StreamRow): boolean {
  if (hasMedia(row)) return false;
  return row.streamData?.type === "error" || ERROR_MARK_RX.test(row.name ?? row.title ?? "");
}

/** Statistics rows are shown, but they are not a source for the title. */
export function isSourceStream(row: StreamRow): boolean {
  return hasMedia(row) || (row.streamData?.type !== "statistic" && !isErrorStream(row));
}
