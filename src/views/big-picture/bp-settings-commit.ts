import { useCallback, useState } from "react";
import { setUiLanguage, type UiLanguage } from "@/lib/i18n";
import { useSettings, type StreamingService } from "@/lib/settings";
import { declineSportsConsent, resetSportsConsent } from "@/lib/sports/consent";
import type { Settings } from "@/lib/settings/types";
import { SFX } from "@/lib/sfx";
import { sublingTvPatch } from "@/lib/subling/tv/config";
import { type ActiveThemeId, fontPairForTheme, getThemeById, TOP_BAR_STYLES } from "@/lib/theme";
import { nextBackgroundImage } from "@/lib/theme-background";
import { bpMenuCollapsePatch } from "./bp-menu-side";
import { bpOverscan, setBpOverscan } from "./bp-safe-area";
import { useBpStudio } from "./studio";

type Commit = (controlId: string, value: string) => void;

export type BpSettingsWriter = {
  settings: Settings;
  overscan: number;
  commit: Commit;
  /** Sound packs are auditioned on focus, so the module theme moves before any
   *  value is committed and has to be put back if the viewer walks away. */
  auditionSound: (value: string) => void;
};

export function useBpSettingsWriter(): BpSettingsWriter {
  const { settings, update, toggleStreaming } = useSettings();
  const studio = useBpStudio();
  const [overscan, setOverscanState] = useState(() => bpOverscan());

  const commit = useCallback<Commit>(
    (id, value) => {
      const on = value === "on";
      if (id === "overscan") {
        const next = Number(value);
        // Both, on purpose: the module holds it for this session and the
        // setting is what survives a restart. bp-shell reads the module once
        // on first render, so nothing re-reads storage mid-session.
        setBpOverscan(next);
        setOverscanState(next);
        update({ bigPictureOverscan: next });
        document.documentElement.style.setProperty("--bp-overscan", String(next));
        return;
      }
      if (id === "quality") {
        update({ posterQuality: value as Settings["posterQuality"] });
        return;
      }
      if (id === "backdrop") {
        update({ bigPictureMosaic: on });
        return;
      }
      if (id === "backdropZoom") {
        update({ bigPictureBackdropZoom: on });
        return;
      }
      if (id === "uiLanguage") {
        setUiLanguage(value as UiLanguage);
        update({ uiLanguage: value as UiLanguage });
        return;
      }
      if (id.startsWith("subling:")) {
        update({ sublingTv: sublingTvPatch(settings, id.slice(8), value) });
        return;
      }
      if (id === "subSize") {
        update({ subFontSize: Number(value) });
        return;
      }
      if (id === "subLang") {
        const picked = settings.preferredSubLangs;
        update({
          preferredSubLangs: picked.includes(value)
            ? picked.filter((l) => l !== value)
            : [...picked, value],
        });
        return;
      }
      if (id === "engine") {
        update({ playerEngine: value as Settings["playerEngine"] });
        return;
      }
      if (id === "playbackSource") {
        update({ playbackSourcePreference: value as Settings["playbackSourcePreference"] });
        return;
      }
      if (id === "preferredMediaServer") {
        update({ preferredMediaServerId: value || null });
        return;
      }
      if (id === "hwdec") {
        update({ mpvHwdec: value as Settings["mpvHwdec"] });
        return;
      }
      if (id === "passthrough") {
        update({ audioPassthrough: on });
        return;
      }
      if (id === "deinterlace") {
        update({ mpvDeinterlace: value as Settings["mpvDeinterlace"] });
        return;
      }
      if (id === "stall") {
        update(
          value === "off"
            ? { autoNextStreamOnStall: false }
            : { autoNextStreamOnStall: true, autoNextStreamOnStallSec: Number(value) },
        );
        return;
      }
      if (id === "seasonSource") {
        update({ seasonSourceLock: on });
        return;
      }
      if (id === "skipIntro") {
        update({ autoSkipIntro: on });
        return;
      }
      if (id === "autoNext") {
        update({ autoPlayNextEpisode: on });
        return;
      }
      if (id === "instantPlay") {
        update({ instantPlay: on });
        return;
      }
      if (id === "homeMode") {
        update({ homeMode: value as Settings["homeMode"] });
        return;
      }
      if (id === "theme") {
        const preset = value as ActiveThemeId;
        const { theme } = settings;
        if (preset === theme.preset) return;
        update({
          theme: {
            ...theme,
            preset,
            fontPair: fontPairForTheme(preset, theme.fontPair),
            backgroundImage: nextBackgroundImage(
              theme.backgroundImage,
              getThemeById(theme.preset),
              getThemeById(preset),
            ),
          },
        });
        return;
      }
      if (id === "menuPosition") {
        update({
          theme: { ...settings.theme, menuPosition: value === "top" ? "top" : "left" },
        });
        return;
      }
      if (id === "topBarStyle") {
        const style = TOP_BAR_STYLES.find((name) => name === value);
        if (style) update({ theme: { ...settings.theme, topBarStyle: style } });
        return;
      }
      if (id === "menuStyle") {
        update({ studioMenuStyle: value === "floating" ? "floating" : "classic" });
        return;
      }
      if (id === "menuCollapse") {
        update(bpMenuCollapsePatch(settings, studio, on));
        return;
      }
      if (id === "cardLabels") {
        update(
          on
            ? { studioCardLabels: true, showCardBadges: true, showDubBadge: true }
            : { studioCardLabels: false },
        );
        return;
      }
      if (id === "hideWatched") {
        update({ hideWatchedInCatalogs: on });
        return;
      }
      if (id === "service") {
        toggleStreaming(value as StreamingService);
        return;
      }
      if (id === "sound") {
        const next = value as Settings["bigPictureSound"];
        update({ bigPictureSound: next });
        SFX.setTheme(next);
        return;
      }
      if (id === "sportsTab") {
        if (on) resetSportsConsent();
        else declineSportsConsent();
        return;
      }
      if (id === "controller") {
        update({ tvNavigation: on });
        return;
      }
      if (id === "autoStart") update({ bigPictureAutoStart: on });
    },
    [settings, studio, toggleStreaming, update],
  );

  const auditionSound = useCallback((value: string) => {
    SFX.setTheme(value as Settings["bigPictureSound"]);
    SFX.click();
  }, []);

  return { settings, overscan, commit, auditionSound };
}
