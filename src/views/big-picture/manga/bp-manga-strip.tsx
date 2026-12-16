import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { PageSize } from "@/lib/manga/tv-reader";
import { BpMangaPage } from "./bp-manga-page";

/** Pixels a second on a 1080-line screen, slowest to fastest. */
export const SCROLL_SPEEDS = [50, 80, 110, 150, 200, 260];
const STEP = 0.72;
const GLIDE_MS = 260;
const AHEAD = 3;

export type StripHandle = {
  /** False when there is nothing further that way. */
  scroll: (direction: 1 | -1) => boolean;
  /** A page on or back. Quick presses add up. */
  jump: (direction: 1 | -1) => boolean;
};

type Props = {
  urls: string[];
  first: number;
  sizes: Map<number, PageSize>;
  gap: boolean;
  attempt: number;
  /** Pixels a second, 0 to hold still. */
  speed: number;
  onSize: (index: number, size: PageSize) => void;
  onPage: (page: number) => void;
  onEnd: () => void;
};

/** The pages as one column. Only the ones around the reader are held in memory. */
export const BpMangaStrip = forwardRef<StripHandle, Props>(function BpMangaStrip(
  { urls, first, sizes, gap, attempt, speed, onSize, onPage, onEnd },
  ref,
) {
  const box = useRef<HTMLDivElement | null>(null);
  const cells = useRef<Array<HTMLDivElement | null>>([]);
  const [at, setAt] = useState(first);
  const glide = useRef<{ frame: number; from: number; target: number; page?: number } | null>(null);
  const count = useRef(urls.length);
  count.current = urls.length;
  const atRef = useRef(first);

  const known = [...sizes.values()].map((s) => s.h / s.w).sort((a, b) => a - b);
  const guess = known.length > 0 ? known[known.length >> 1] : 1.42;

  const stop = useCallback(() => {
    if (glide.current) cancelAnimationFrame(glide.current.frame);
    glide.current = null;
  }, []);

  const glideTo = useCallback(
    (target: number, page?: number) => {
      const el = box.current;
      if (!el) return;
      stop();
      const started = performance.now();
      const job = { frame: 0, from: el.scrollTop, target, page };
      const tick = (now: number) => {
        const x = Math.min(1, (now - started) / GLIDE_MS);
        el.scrollTop = job.from + (job.target - job.from) * (1 - (1 - x) ** 3);
        if (x < 1) job.frame = requestAnimationFrame(tick);
        else glide.current = null;
      };
      job.frame = requestAnimationFrame(tick);
      glide.current = job;
    },
    [stop],
  );

  useImperativeHandle(
    ref,
    () => ({
      scroll: (direction) => {
        const el = box.current;
        if (!el) return false;
        const end = el.scrollHeight - el.clientHeight;
        const from = glide.current?.target ?? el.scrollTop;
        if (direction > 0 ? from >= end - 4 : from <= 4) return false;
        glideTo(Math.max(0, Math.min(end, from + direction * el.clientHeight * STEP)));
        return true;
      },
      jump: (direction) => {
        const el = box.current;
        if (!el) return false;
        const page = (glide.current?.page ?? atRef.current) + direction;
        const cell = cells.current[page];
        if (!cell || page < 0 || page >= count.current) return false;
        glideTo(Math.min(cell.offsetTop, el.scrollHeight - el.clientHeight), page);
        return true;
      },
    }),
    [glideTo],
  );

  // A new chapter, or the strip replacing another layout, opens on its page.
  useLayoutEffect(() => {
    stop();
    atRef.current = first;
    setAt(first);
    const el = box.current;
    const cell = cells.current[first];
    if (el && cell) el.scrollTop = cell.offsetTop;
    // first only says where to open; later it follows the scrolling itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urls, stop]);
  useEffect(() => stop, [stop]);

  // Heights are guessed until a page loads. Without this, pages above growing to their real
  // height would push the reader back to an earlier page.
  const tops = useRef<{ urls: string[]; list: number[] }>({ urls: [], list: [] });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const list = urls.map((_, i) => cells.current[i]?.offsetTop ?? 0);
    const before = tops.current.urls === urls ? tops.current.list[atRef.current] : undefined;
    tops.current = { urls, list };
    const moved = before === undefined ? 0 : list[atRef.current] - before;
    if (moved === 0) return;
    el.scrollTop += moved;
    if (glide.current) {
      glide.current.from += moved;
      glide.current.target += moved;
    }
  }, [urls, sizes, gap]);

  const end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    const el = box.current;
    if (!el || speed <= 0) return;
    let last = performance.now();
    let exact = el.scrollTop;
    let frame = requestAnimationFrame(function tick(now) {
      const step = (speed * el.clientHeight * Math.min(100, now - last)) / 1_080_000;
      last = now;
      // scrollTop keeps whole pixels, so slow speeds need the fraction kept here.
      if (Math.abs(exact - el.scrollTop) > 2) exact = el.scrollTop;
      exact += step;
      el.scrollTop = exact;
      if (el.scrollTop >= el.scrollHeight - el.clientHeight - 1) {
        end.current();
        return;
      }
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [speed, urls]);

  const onScroll = () => {
    const el = box.current;
    if (!el) return;
    const last = el.scrollTop >= el.scrollHeight - el.clientHeight - 4;
    const middle = el.scrollTop + el.clientHeight / 2;
    let page = last ? urls.length - 1 : 0;
    if (!last)
      for (let i = 0; i < urls.length; i += 1) {
        const cell = cells.current[i];
        if (!cell || cell.offsetTop > middle) break;
        page = i;
      }
    if (page === atRef.current) return;
    atRef.current = page;
    setAt(page);
    onPage(page);
  };

  return (
    <div
      ref={box}
      onScroll={onScroll}
      className="absolute inset-0 overflow-y-auto overflow-x-hidden [overflow-anchor:none] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <div
        className="relative mx-auto flex w-[min(62vw,108vh)] flex-col"
        style={{ gap: gap ? "2.4vh" : 0 }}
      >
        {urls.map((url, i) => {
          const size = sizes.get(i);
          return (
            <div
              key={url}
              ref={(el) => {
                cells.current[i] = el;
              }}
              className="relative w-full overflow-hidden"
              style={{ paddingTop: `${(size ? size.h / size.w : guess) * 100}%` }}
            >
              <div className="absolute inset-0">
                {i >= at - 2 && i <= at + AHEAD && (
                  <BpMangaPage
                    url={url}
                    index={i}
                    attempt={attempt}
                    onSize={onSize}
                    className="block h-full w-full"
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
});
