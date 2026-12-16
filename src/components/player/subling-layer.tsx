import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { findHotkeyMatch, isTypingTarget } from "@/lib/hotkeys";
import type { PlayerBridge, PlayerSeekPrecision } from "@/lib/player/bridge";
import { usePlayerControlsInset } from "@/lib/player/controls-inset";
import { isLivePlaybackSrc } from "@/lib/player/live-src";
import { useSettings } from "@/lib/settings";
import {
  connectPlayer,
  installSublingHost,
  type OverlayStatus,
  type SublingWindow,
} from "@/lib/subling/host";
import { SublingPlayerLink, type LinkInput } from "@/lib/subling/player-link";
import { setSublingLineShown, startSublingEngine } from "@/lib/subling/state";
import type { PlayerSrc } from "@/lib/view";

const TOP_BAR_PX = 76;
const CONTROLS = "button, a, input, select, textarea, [role=slider], [role=menu], [role=dialog]";

function mediaOf(src: PlayerSrc): { id: string; title: string } {
  const { episode } = src;
  const season = episode?.imdbSeason ?? episode?.season;
  const number = episode?.imdbEpisode ?? episode?.episode;
  const name = src.meta.name || src.title || "Harbor";
  if (!episode) return { id: src.meta.id, title: name };
  return { id: `${src.meta.id}:${season}:${number}`, title: `${name} S${season} E${number}` };
}

type Props = {
  bridgeRef: RefObject<PlayerBridge | null>;
  src: PlayerSrc;
  showChrome: boolean;
  seekTo: (sec: number, precision?: PlayerSeekPrecision) => void;
  playPauseToggle: () => void;
};

/**
 * Subling over the video: its line with translations, word look-ups, cards and lists. A
 * see-through frame that lets the pointer through to Harbor except over Subling's own parts.
 */
export function SublingLayer(props: Props) {
  const { bridgeRef, showChrome } = props;
  const { settings } = useSettings();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const linkRef = useRef<SublingPlayerLink | null>(null);
  const propsRef = useRef(props);
  const overridesRef = useRef(settings.hotkeys);
  const keysFirstRef = useRef(settings.sublingKeysFirst);
  const offersMadeRef = useRef(settings.sublingOfferMade);
  const [over, setOver] = useState(false);
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState(false);
  const openRef = useRef(false);
  const controlsInset = usePlayerControlsInset();

  // A card that closes gives the keyboard back.
  useEffect(() => {
    if (!open) window.focus();
  }, [open]);

  useLayoutEffect(() => {
    propsRef.current = props;
    overridesRef.current = settings.hotkeys;
    keysFirstRef.current = settings.sublingKeysFirst;
    offersMadeRef.current = settings.sublingOfferMade;
  });

  // The frame's page looks for the host while it loads.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    installSublingHost();
    startSublingEngine();
    setReady(true);
  }, []);

  useEffect(() => {
    const bridge = bridgeRef.current;
    if (!bridge) return;
    const page = () => (frameRef.current?.contentWindow ?? null) as SublingWindow | null;
    const input = (): LinkInput => {
      const { src, seekTo, playPauseToggle } = propsRef.current;
      const { id, title } = mediaOf(src);
      return {
        bridge: bridgeRef.current ?? bridge,
        mediaId: id,
        title,
        source: { url: src.url, headers: src.headers },
        live: isLivePlaybackSrc(src),
        offersMade: offersMadeRef.current,
        // To the start of a line, not to the picture a file happens to keep near it.
        seekTo: (sec) => seekTo(sec, "exact"),
        playPauseToggle,
      };
    };
    const box = () => {
      const frame = frameRef.current;
      return { width: frame?.clientWidth ?? 0, height: frame?.clientHeight ?? 0 };
    };
    const onStatus = (status: OverlayStatus) => {
      setSublingLineShown(status.showing);
      setOpen(status.open);
      setPanel(status.panel);
      openRef.current = status.open;
    };
    const link = new SublingPlayerLink(page, input, box, onStatus, () => chromeRef.current());
    linkRef.current = link;
    const disconnect = connectPlayer(link);
    return () => {
      disconnect();
      link.close();
      linkRef.current = null;
      setSublingLineShown(false);
    };
  }, [bridgeRef]);

  const chromeRef = useRef(() => {});
  useEffect(() => {
    chromeRef.current = () => {
      const bottom = Math.round(controlsInset * (frameRef.current?.clientHeight ?? 0));
      linkRef.current?.chrome(showChrome, TOP_BAR_PX, bottom);
    };
    chromeRef.current();
  }, [showChrome, controlsInset]);

  // The pointer over Harbor: ask Subling whether something of its own is there.
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const rect = frameRef.current?.getBoundingClientRect();
      if (!rect) return;
      const target = event.target instanceof Element ? event.target : null;
      const onControl = !!target?.closest(CONTROLS);
      const { clientX, clientY } = event;
      const hit = linkRef.current?.pointer(clientX - rect.left, clientY - rect.top, !onControl);
      setOver(!!hit && !onControl);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  // Subling's keys while Harbor has the keyboard, unless Harbor uses the key itself.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || isTypingTarget(event)) return;
      const overrides = overridesRef.current;
      if (findHotkeyMatch(event, overrides, "Player")) return;
      if (findHotkeyMatch(event, overrides, "Global")) return;
      linkRef.current?.pressKey(event);
    };
    // Before Harbor: Escape closes Subling's card, not the player, and Subling's line keys.
    const onFirst = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || isTypingTarget(event)) return;
      const link = linkRef.current;
      const closesCard = event.key === "Escape" && openRef.current;
      if (!closesCard && !(keysFirstRef.current && link?.wantsKey(event))) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      link?.pressKey(event);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keydown", onFirst, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keydown", onFirst, true);
    };
  }, []);

  // And the other way round: inside the frame the pointer leaving Subling's parts, and keys it
  // does not use, go back to Harbor.
  const onLoad = () => {
    const page = frameRef.current?.contentWindow as (SublingWindow & typeof globalThis) | null;
    if (!page) return;
    page.addEventListener("pointermove", (event) => {
      setOver(linkRef.current?.pointer(event.clientX, event.clientY, true) ?? false);
    });
    page.document.documentElement.addEventListener("pointerleave", () => setOver(false));
    page.addEventListener("pointerup", () => {
      setTimeout(() => {
        // The keyboard is Harbor's again, unless a card or a text field uses it.
        const free = page.document.activeElement === page.document.body;
        if (free && !page.__slHarbor?.status().open) window.focus();
      }, 50);
    });
    page.addEventListener("keydown", (event) => {
      if (!event.isTrusted || event.defaultPrevented) return;
      const { key, code, shiftKey, altKey, ctrlKey, metaKey, repeat } = event;
      const init = { key, code, shiftKey, altKey, ctrlKey, metaKey, repeat };
      window.dispatchEvent(
        new KeyboardEvent("keydown", { ...init, bubbles: true, cancelable: true }),
      );
    });
  };

  if (!ready) return null;
  return (
    <iframe
      ref={frameRef}
      title="Subling"
      src="/subling/mac/overlay.html"
      allow="microphone; autoplay"
      onLoad={onLoad}
      // The page's own scheme: another one would paint the frame opaque.
      style={{ colorScheme: "light" }}
      className={`absolute inset-0 h-full w-full border-0 bg-transparent ${open || panel ? "z-[60]" : "z-[5]"} ${
        over || open ? "pointer-events-auto" : "pointer-events-none"
      }`}
    />
  );
}
