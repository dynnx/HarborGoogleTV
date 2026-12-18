// Some sources cut their page images into tiles or scramble the file. The source knows how to undo
// it, so a page that needs that keeps the step here and every download of it goes through finishPage.

export type PageWork = (bytes: Uint8Array) => Promise<Uint8Array>;

const CAP = 6_000;
const steps = new Map<string, PageWork>();

export function setPageWork(url: string, work: PageWork | null): void {
  steps.delete(url);
  if (!work) return;
  if (steps.size >= CAP) {
    const oldest = steps.keys().next().value;
    if (oldest !== undefined) steps.delete(oldest);
  }
  steps.set(url, work);
}

export const hasPageWork = (url: string): boolean => steps.has(url);

export async function finishPage(url: string, bytes: Uint8Array): Promise<Uint8Array> {
  const work = steps.get(url);
  return work ? work(bytes) : bytes;
}
