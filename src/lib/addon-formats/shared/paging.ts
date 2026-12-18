type Page<T> = { entries: T[]; more: boolean };
type Cursor = { starts: Map<number, number>; end: boolean };

const MAX_STEPS = 20;
const MAX_LISTS = 200;

/** Harbor asks from the number of titles it already has, a source counts pages. This remembers
 * where each page of each list began. */
export class Paging {
  private readonly cursors = new Map<string, Cursor>();

  async read<T>(
    key: string,
    offset: number,
    load: (page: number) => Promise<Page<T>>,
  ): Promise<T[]> {
    let cursor = this.cursors.get(key);
    if (!cursor || offset <= 0) {
      cursor = { starts: new Map([[0, 1]]), end: false };
      if (this.cursors.size > MAX_LISTS) this.cursors.clear();
      this.cursors.set(key, cursor);
    }
    for (let i = 0; i < MAX_STEPS; i++) {
      const at = [...cursor.starts.keys()].sort((a, b) => a - b);
      const start = at.find((n) => n >= offset) ?? at[at.length - 1]!;
      if (start < offset && cursor.end) return [];
      const page = cursor.starts.get(start)!;
      const got = await load(page);
      if (!got.more || !got.entries.length) cursor.end = true;
      else cursor.starts.set(start + got.entries.length, page + 1);
      if (start >= offset) return got.entries;
      if (cursor.end) return [];
    }
    return [];
  }
}
