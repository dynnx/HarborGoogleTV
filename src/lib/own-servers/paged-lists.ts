export type ListPage<T> = { items: T[]; next?: string | number };

/** Loads one page. It is made once per list, so it may remember where it was. */
export type PageLoader<T> = (cursor: string | number | undefined) => Promise<ListPage<T>>;

type List<T> = {
  load: PageLoader<T>;
  items: T[];
  next?: string | number;
  started: boolean;
  seen: Set<string | number>;
  tail: Promise<unknown>;
};

const MAX_LISTS = 24;
// A server can answer page after page with nothing to show, so one scroll asks for only so many.
const MAX_LOADS = 12;

/**
 * The screens ask for "the items after number 48". Servers count in pages of their own, follow
 * links, or return things that have to be left out, so what was already loaded is kept here.
 */
export function createPagedLists<T>() {
  const lists = new Map<string, List<T>>();

  return {
    async read(
      key: string,
      offset: number,
      count: number,
      open: () => PageLoader<T>,
    ): Promise<T[]> {
      let list = lists.get(key);
      if (!list || offset <= 0) {
        list = {
          load: open(),
          items: [],
          started: false,
          seen: new Set(),
          tail: Promise.resolve(),
        };
        lists.delete(key);
        lists.set(key, list);
        while (lists.size > MAX_LISTS) lists.delete(lists.keys().next().value!);
      }
      const current = list;
      const fill = async () => {
        const wanted = Math.max(0, offset) + count;
        const loads = MAX_LOADS + Math.ceil(Math.max(0, offset) / Math.max(1, count));
        for (let n = 0; n < loads && current.items.length < wanted; n++) {
          if (current.started && current.next === undefined) break;
          const page = await current.load(current.next);
          current.started = true;
          current.items.push(...page.items);
          const next = page.next;
          current.next = next === undefined || current.seen.has(next) ? undefined : next;
          if (next !== undefined) current.seen.add(next);
        }
      };
      const run = current.tail.then(fill, fill);
      current.tail = run.catch(() => undefined);
      await run;
      const from = Math.max(0, offset);
      return current.items.slice(from, from + count);
    },
    clear(prefix = ""): void {
      for (const key of [...lists.keys()]) if (key.startsWith(prefix)) lists.delete(key);
    },
  };
}
