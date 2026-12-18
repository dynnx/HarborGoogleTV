import { emptyRoster, readRoster, type RosterBook } from "./roster";

const KEY = "harbor.github.roster.v1";

export function loadRosterBook(): RosterBook {
  try {
    return readRoster(localStorage.getItem(KEY));
  } catch {
    return emptyRoster();
  }
}

export function saveRosterBook(book: RosterBook): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(book));
  } catch {
    // The next round finds out the same again.
  }
}

/** Signed out, or signed in as someone else: the profiles here are nobody's yet. */
export function forgetRosterBook(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    void 0;
  }
}

/** Someone took a profile off this device, so it goes on the others as well. */
export function noteCloudProfileDeleted(localId: string): void {
  const book = loadRosterBook();
  if (!book.ids[localId] || book.gone.includes(localId)) return;
  saveRosterBook({ ...book, gone: [...book.gone, localId] });
}
