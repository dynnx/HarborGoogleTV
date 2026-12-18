import { Fragment, useCallback, useLayoutEffect, useRef, useState } from "react";
import { HarborMark } from "@/components/icons/harbor-mark";
import { useHarborLogo } from "@/lib/harbor-logo";
import { BpProfileMenu } from "./bp-profile-menu";
import { BpStatus } from "./bp-status";
import { useBpT } from "./bp-i18n";
import { openBpNav, type BpNavEntry, type BpNavGroup, type BpNavKind } from "./bp-studio-nav";
import { useClock } from "./bp-top-bar";

// The Studio menu across the top: the sidebar's groups in one flat bar, names
// only, or icons only with Collapse menu. Settings and the profile sit outside
// the scrolling part so both are always on screen. The track is not a
// data-bp-scroll-x, because the focus engine would then stop Right at its end;
// it follows the ring itself.

type Hint = { x: number; label: string } | null;

function BarItem({
  entry,
  on,
  icons,
  title,
  onHint,
}: {
  entry: BpNavEntry;
  on: boolean;
  icons: boolean;
  title: string;
  onHint: (el: HTMLElement | null, label: string) => void;
}) {
  const Icon = entry.icon;
  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-nav-item={icons ? "icon" : "name"}
      data-bp-tab={entry.kind}
      data-bp-tab-on={on ? "true" : undefined}
      onClick={() => openBpNav(entry.kind)}
      onFocus={(e) => onHint(e.currentTarget, icons ? title : "")}
      onBlur={() => onHint(null, "")}
      aria-label={title}
      aria-current={on ? "page" : undefined}
    >
      {icons ? (
        <span data-bp-nav-icon>
          <Icon strokeWidth={on ? 2.2 : 1.75} aria-hidden />
        </span>
      ) : (
        title
      )}
    </button>
  );
}

export function BpStudioBar({
  groups,
  active,
  icons,
}: {
  groups: BpNavGroup[];
  active: BpNavKind;
  icons: boolean;
}) {
  const t = useBpT();
  const clock = useClock();
  const { mark } = useHarborLogo();
  const navRef = useRef<HTMLElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [hint, setHint] = useState<Hint>(null);
  const settings = groups.flatMap((g) => g.entries).find((e) => e.kind === "settings");
  const strip = groups.filter((g) => g.id !== "manage");

  const reveal = useCallback((el: HTMLElement | null | undefined) => {
    const track = trackRef.current;
    if (!track || !el || !track.contains(el)) return;
    const a = track.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    track.scrollLeft += b.left + b.width / 2 - (a.left + a.width / 2);
    // Names that do not all fit start on a whole name, not a slice of one.
    const cut = Array.from(track.children).find((c) => {
      const r = c.getBoundingClientRect();
      return r.left < a.left && r.right > a.left + 1;
    });
    const right = el.getBoundingClientRect().right;
    if (cut && track.scrollLeft > 0) {
      const back = a.left - cut.getBoundingClientRect().left;
      if (right + back <= a.right) track.scrollLeft -= back;
    }
  }, []);

  const onHint = useCallback(
    (el: HTMLElement | null, label: string) => {
      reveal(el);
      const nav = navRef.current;
      if (!el || !nav || !label) {
        setHint(null);
        return;
      }
      const a = el.getBoundingClientRect();
      setHint({ x: a.left - nav.getBoundingClientRect().left + a.width / 2, label });
    },
    [reveal],
  );

  useLayoutEffect(() => {
    reveal(trackRef.current?.querySelector<HTMLElement>("[data-bp-tab-on='true']"));
  }, [active, icons, strip.length, reveal]);

  return (
    <header data-bp-top-bar data-bp-studio-bar className="h-[var(--bp-bar-h)]">
      <div data-bp-nav-brand>
        {mark ? <img src={mark} alt="" draggable={false} /> : <HarborMark />}
        {icons && <span data-bp-nav-name>Harbor</span>}
      </div>
      <nav ref={navRef} data-bp-row>
        <div ref={trackRef} data-bp-bar-track>
          {strip.map((group, i) => (
            <Fragment key={group.id}>
              {i > 0 && icons && <span aria-hidden data-bp-bar-line />}
              {group.entries.map((entry) => (
                <BarItem
                  key={entry.kind}
                  entry={entry}
                  on={entry.kind === active}
                  icons={icons}
                  title={t(entry.label)}
                  onHint={onHint}
                />
              ))}
            </Fragment>
          ))}
        </div>
        {settings && (
          <BarItem
            entry={settings}
            on={active === "settings"}
            icons
            title={t(settings.label)}
            onHint={onHint}
          />
        )}
        <BpProfileMenu onHint={onHint} />
        {hint && (
          <span aria-hidden data-bp-bar-hint style={{ left: hint.x }}>
            {hint.label}
          </span>
        )}
      </nav>
      <div data-bp-bar-end>
        <BpStatus />
        <span data-bp-clock data-bp-nav-clock>
          {clock}
        </span>
      </div>
    </header>
  );
}
