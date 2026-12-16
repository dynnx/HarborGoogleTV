import { setMangaReadIntent } from "@/lib/manga/read-intent";
import { linkedIds, placesFor } from "@/lib/manga/reading-links";
import type { MangaListing } from "@/lib/manga/directory";
import { listMangaProgress } from "@/lib/manga-progress";
import { getBigPictureState, goBigPictureTab } from "@/lib/big-picture";
import { dispatchRemoteCommand, readRemotePlayback } from "@/lib/remote/session";
import type { LinkControl } from "./control";

const VOLUME_STEP = 0.05;

/** What an iPhone's remote does on a computer: the same as Harbor's own web remote. */
export const desktopControl: Omit<LinkControl, "type"> = {
  press: (key) => void dispatchRemoteCommand({ action: "nav", key }),
  page: (page) => {
    if (page !== "search") return void dispatchRemoteCommand({ action: "goView", view: page });
    if (getBigPictureState().active) goBigPictureTab("search");
    else void dispatchRemoteCommand({ action: "openSearch" });
  },
  volume: (step) => {
    const snap = readRemotePlayback()?.snap;
    if (!snap) return;
    if (step === 0) void dispatchRemoteCommand({ action: "setMuted", muted: !snap.muted });
    else
      void dispatchRemoteCommand({ action: "setVolume", volume: snap.volume + step * VOLUME_STEP });
  },
  done: () => void dispatchRemoteCommand({ action: "submitText" }),
};

/** Opens a title on the Manga page, at the place it was left when there is one. */
export function openListing(
  listing: MangaListing,
  profile: string,
  openManga: (id: string) => void,
): boolean {
  const place = placesFor(listing, listMangaProgress(profile))[0];
  if (place) setMangaReadIntent(place);
  const id = place?.id ?? linkedIds(listing.key)[0];
  if (!id) return false;
  openManga(id);
  return true;
}
