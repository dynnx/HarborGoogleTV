import { useEffect, useState } from "react";
import { flagSrc } from "@/components/flag";
import type { Settings } from "@/lib/settings/types";
import { bpOverscanLabel, type BpCatId, type BpT } from "./bp-settings-catalog";

const STILL = "https://image.tmdb.org/t/p/w780/eGX66zonvc4bXg3rM08RUxdYSDx.jpg";

// The player renders at panel height; the preview box is a fifth of that, so a
// proportional subtitle is four pixels tall and unreadable. Linear keeps the
// ratio between the four sizes exact while staying legible at ten feet.
const SUB_PREVIEW_SCALE = 0.55;

function useAppVersion(): string {
  const [version, setVersion] = useState("");
  useEffect(() => {
    let alive = true;
    import("@tauri-apps/api/app")
      .then((m) => m.getVersion())
      .then((v) => {
        if (alive) setVersion(v);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return version;
}

// Capped by viewport HEIGHT, not width. As a bare w-full 16:9 box the preview
// took the full pane width, so on a 1920 window the ~1300px pane drew it 731px
// tall and it swallowed the screen while ignoring how tall the screen was. The
// max-width is the height cap expressed through the aspect ratio: width can never
// exceed 42vh*16/9, so height never exceeds 42vh, and on a narrow pane it shrinks
// to fit instead. Left aligned with the title rather than centred.
function Screen({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="pointer-events-none relative w-full max-w-[calc(clamp(110px,24vh,260px)*16/9)] shrink-0 overflow-hidden rounded-[var(--bp-r-md)] bg-[var(--bp-void)] ring-1 ring-[var(--bp-edge)]"
      style={{ aspectRatio: "16 / 9" }}
    >
      {children}
    </div>
  );
}

function PicturePreview({ overscan, t }: { overscan: number; t: BpT }) {
  const inset = `${overscan * 100}%`;
  return (
    <Screen>
      <img
        src={STILL}
        alt=""
        loading="lazy"
        decoding="async"
        className="absolute inset-0 h-full w-full object-cover opacity-45"
      />
      <span
        aria-hidden
        className="absolute rounded-[4px] border-2 border-dashed border-[var(--bp-focus-stroke)]"
        style={{ inset }}
      />
      <span className="absolute inset-x-0 bottom-0 flex items-center justify-center pb-[6%]">
        <span className="rounded-full bg-[var(--bp-void)]/80 px-[clamp(10px,1vw,18px)] py-[clamp(3px,0.5vh,7px)] text-[clamp(11px,1.5vh,16px)] font-bold text-ink">
          {bpOverscanLabel(t, overscan)}
        </span>
      </span>
    </Screen>
  );
}

function SubtitlePreview({ s, t }: { s: Settings; t: BpT }) {
  const marks = s.preferredSubLangs.map(flagSrc).filter((v): v is string => v !== null);
  return (
    <>
      <Screen>
        <img
          src={STILL}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover opacity-70"
        />
        <span
          aria-hidden
          className="absolute inset-0"
          style={{ background: "linear-gradient(0deg, var(--bp-void) 4%, transparent 46%)" }}
        />
        <span className="absolute inset-x-0 bottom-[9%] flex justify-center px-[8%]">
          <span
            className="text-center font-semibold leading-snug text-ink"
            style={{
              fontSize: `${Math.round(s.subFontSize * SUB_PREVIEW_SCALE)}px`,
              textShadow: "0 2px 6px rgba(0,0,0,0.9)",
            }}
          >
            {t("This is how a subtitle will look.")}
          </span>
        </span>
      </Screen>
      {marks.length > 0 && (
        <div className="flex items-center gap-[clamp(5px,0.5vw,10px)]">
          {marks.slice(0, 8).map((src, i) => (
            <span
              key={src}
              className="relative flex shrink-0 items-center justify-center overflow-hidden rounded-full ring-1 ring-[var(--bp-edge)]"
              style={{ width: "clamp(22px,2.4vw,36px)", aspectRatio: "1" }}
            >
              <img src={src} alt="" className="h-full w-full object-cover" />
              {i === 0 && (
                <span
                  className="absolute inset-0 flex items-center justify-center text-[clamp(8px,1vh,12px)] font-bold text-ink"
                  style={{ background: "color-mix(in oklab, var(--bp-void) 62%, transparent)" }}
                >
                  1
                </span>
              )}
            </span>
          ))}
        </div>
      )}
    </>
  );
}

function Bars({ count, tall }: { count: number; tall?: boolean }) {
  return (
    <span className="flex w-full gap-[3px]">
      {Array.from({ length: count }).map((_, i) => (
        <span
          key={i}
          className={`flex-1 rounded-[2px] bg-[var(--bp-panel-2)] ${tall ? "h-[34px]" : "h-[22px]"}`}
        />
      ))}
    </span>
  );
}

function HomePreview({ mode }: { mode: Settings["homeMode"] }) {
  return (
    <Screen>
      <span className="absolute inset-0 flex flex-col gap-[6px] p-[5%]">
        {mode === "harbor" ? (
          <>
            <span
              className="w-full flex-1 rounded-[4px]"
              style={{
                background: "var(--bp-on)",
              }}
            />
            <Bars count={7} />
          </>
        ) : (
          <>
            <span className="h-[6px] w-[30%] rounded-full bg-[var(--bp-panel-2)]" />
            <Bars count={5} tall />
            <span className="h-[6px] w-[22%] rounded-full bg-[var(--bp-panel-2)]" />
            <Bars count={7} />
          </>
        )}
      </span>
    </Screen>
  );
}

/**
 * The picture a category can show before its controls, the way the desktop
 * settings page puts a live preview above a group (SettingsWorkbench in
 * src/views/settings/kit.tsx). Categories with nothing to picture show the app
 * version on Interface and nothing elsewhere: the controls under the title
 * already say every current value.
 */
export function BpSettingsPreview({
  cat,
  s,
  t,
  overscan,
}: {
  cat: BpCatId;
  s: Settings;
  t: BpT;
  overscan: number;
}) {
  const version = useAppVersion();
  if (cat === "picture") return <PicturePreview overscan={overscan} t={t} />;
  if (cat === "subtitles") return <SubtitlePreview s={s} t={t} />;
  if (cat === "home") return <HomePreview mode={s.homeMode} />;
  if (cat === "interface" && version) {
    return (
      <p className="text-[clamp(12px,1.8vh,18px)] text-ink-subtle">
        {t("Version")} {version}
      </p>
    );
  }
  return null;
}
