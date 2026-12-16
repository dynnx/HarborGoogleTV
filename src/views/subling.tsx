import { useCallback, useEffect, useRef, useState } from "react";
import { Globe, Search } from "lucide-react";
import { useT } from "@/lib/i18n";
import { installSublingHost, onSublingPage, type SublingWindow } from "@/lib/subling/host";
import {
  OPEN_SUBLING_EVENT,
  SUBLING_PAGES,
  pageOf,
  takeAskedPage,
  type SublingPageId,
} from "@/lib/subling/pages";
import { startSublingEngine } from "@/lib/subling/state";
import { useSessionState } from "@/lib/session-state";

const TAB =
  "flex h-8 items-center rounded-full px-3.5 text-[12.5px] font-semibold transition duration-150 active:scale-[0.96]";
const TOOL =
  "inline-flex h-8 items-center gap-1.5 rounded-full bg-elevated/50 px-3 text-[12px] font-semibold text-ink-muted ring-1 ring-edge-soft transition-colors hover:text-ink";

/** Subling's own pages inside Harbor, in Harbor's colours. */
export function SublingView({ active }: { active: boolean }) {
  const t = useT();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [page, setPage] = useSessionState<SublingPageId>("subling.page", "home");
  const [first, setFirst] = useState<string | null>(null);

  const go = useCallback(
    (path: string) => {
      setPage(pageOf(path));
      const frame = frameRef.current?.contentWindow;
      if (frame) frame.location.href = `/subling/${path}`;
    },
    [setPage],
  );

  useEffect(() => {
    installSublingHost();
    startSublingEngine();
    const start = takeAskedPage() ?? SUBLING_PAGES.find((p) => p.id === page)?.path;
    setFirst(`/subling/${start}`);
    // Only where it starts: after that the frame moves by itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const open = () => {
      const path = takeAskedPage();
      if (path) go(path);
    };
    window.addEventListener(OPEN_SUBLING_EVENT, open);
    const stop = onSublingPage((from) => {
      const { pathname, hash } = from.location;
      if (from === frameRef.current?.contentWindow) {
        setPage(pageOf(pathname.slice("/subling/".length) + hash));
      }
    });
    return () => {
      window.removeEventListener(OPEN_SUBLING_EVENT, open);
      stop();
    };
  }, [go, setPage]);

  const subling = () => (frameRef.current?.contentWindow as SublingWindow | null)?.SL;

  return (
    <main className="flex min-h-0 flex-1 flex-col bg-canvas pt-[max(6rem,var(--harbor-floating-back-space,0px))] lg:pt-[max(7rem,var(--harbor-floating-back-space,0px))]">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 px-5 pb-4 sm:px-8 lg:px-12">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <h1 className="text-[28px] font-semibold tracking-tight text-ink">{t("Subling")}</h1>
          <nav aria-label={t("Subling")} className="flex flex-wrap items-center gap-1.5">
            {SUBLING_PAGES.map(({ id, label, path }) => (
              <button
                key={id}
                type="button"
                aria-current={page === id ? "page" : undefined}
                onClick={() => go(path)}
                className={`${TAB} ${
                  page === id
                    ? "bg-ink text-canvas"
                    : "bg-elevated/50 text-ink-muted ring-1 ring-edge-soft hover:bg-elevated hover:text-ink"
                }`}
              >
                {t(label)}
              </button>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className={TOOL}
            onClick={() =>
              subling()?.LangSheet?.open({ full: true, showNative: true, showLevel: true })
            }
          >
            <Globe size={14} />
            {t("Language")}
          </button>
          <button type="button" className={TOOL} onClick={() => subling()?.Palette?.open({})}>
            <Search size={14} />
            {t("Search")}
          </button>
        </div>
      </header>
      {first && (
        <iframe
          ref={frameRef}
          title={t("Subling")}
          src={first}
          tabIndex={active ? 0 : -1}
          allow="microphone; autoplay; clipboard-write"
          className="min-h-0 w-full flex-1 border-0 bg-canvas"
        />
      )}
    </main>
  );
}
