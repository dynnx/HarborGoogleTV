import { DEFAULT } from "@/lib/settings/defaults";
import type { Settings } from "@/lib/settings/types";
import { canonical, type Json, type SyncLine } from "@/lib/tv-link/sync";

const PREFIX = "set|web|";

/**
 * The settings that are the same on every Harbor made from this code: the Mac, Google TV and
 * the server. Written out by hand on purpose. Never add a key, a sign-in, an address, a folder,
 * code that runs, or something that depends on the screen, the window or the graphics of one
 * device. What the iPhone and Apple TV understand too has a line of its own in sync-lines.ts.
 */
const NAMES =
  `festiveSnow festiveCountdown festivePalette soundTheme blurComments blurEpisodes
  region preferredLanguages requirePreferredLanguage tmdbLanguage tmdbImageLangs uiLanguage
  translateTitles translateDescriptions animeTitleLanguage feedLocaleBias weekStartsMonday
  tvCardOptions showImdbBadge showSubtitleIndicator showTmdbBadge showRtBadge showMalBadge
  animeCardRating showMetacriticBadge showLetterboxdBadge showMdblistBadge showTraktBadge
  showDetailRatings showImdbDetail showTmdbDetail showMalDetail showRtDetail showRtAudienceDetail
  showLetterboxdDetail showMetacriticDetail showTraktDetail showMdblistDetail showTraktComments
  showSimklBadge showSimklDetail showDubBadge showPopcornBadge cardBadgeLimit showQualityBadge
  qualityBadgeStyle showCardBadges badgePlacement watchlistBadge top10Ribbon top10RibbonSide
  cardAwardDisplay awardTabPosition showWatchedButton showLocalLibraryBadge showWatchedBadge
  homeLanguages posterRadius hidePosterTitles hoverPreviewEnabled hoverPreviewPlacement
  cardHoverStyle rowCardStyle tvCardLogoPos cardHoverShine showPosterFriendRatings
  playerTitleSeriesFirst playerTitleLogo
  heroFeed heroFull heroShadow heroTrailers heroTrailerAudio heroBackdropCarousel
  detailTrailerAutoplay detailTrailerAudio scrollUpTrailer
  homeMode homeRows animeRows navCustomization homeShowAllAddonRows homeNewEpisodes startPage
  classicCatalogSource catalogsPinned catalogsHidden streaming libraryBookmarkedOnly librarySort
  libraryHiddenTabs libraryHero showPlaylistsTab showSimklCard showLetterboxdCard
  externalContinueWatching cwSources cwAdvanceNext cwHideCaughtUp cwPlayUnreleased animeCwEnd
  cwPreferEpisodeStill animeOnlyInAnimeRoom hideWatchedInCatalogs hideWatchedInHero
  hideWatchedInMoreLikeThis moreLikeThisOnAiringSeries hideUnreleased hideContent
  addonOnlyMetadata metadataSourceLabels searchTmdbTopMatch cinemetaEnabled
  spoilerHideThumbnails spoilerHideTitles spoilerHideDescriptions spoilerSkipNext
  episodeLayout showEpisodeJumper episodeSort episodeAutoScroll showEpisodeRating
  showEpisodeDescription episodeHiding hdEpisodeImages episodeArcGroups episodeOrderProvider
  tvdbSeasonType tvdbOrderPanel tvdbSeasonExplorer
  resumePrompt resumePlayback animeWatchedThreshold nonAnimeWatchedThreshold
  contentAdvisoryToast contentAdvisoryTheme contentAdvisoryShowIgnore
  customPlaybackSpeeds customSleepMinutes defaultPlaybackSpeed
  playerShellId playerChromeTheme playerMenuBlack playerVolumeHud playerVolumeHudPosition
  playerSpeedHud playerSpeedHudPosition seekBackStepSec seekForwardStepSec seekBackStepShortSec
  seekForwardStepShortSec seekBackStepLongSec seekForwardStepLongSec halfSpeedRate speedDownStep
  speedUpStep seekBarStyle seekBarHeight seekBarColor seekBarFill seekBarChapters
  seekBarFillOpacity seekDotShape seekDotHover seekDotSize
  autoSkipAd showSkipButton skipButtonHideSec nextEpisodeLeadSec endScreenLeadSec
  endScreenCountdownSec endScreenOnZero stillWatching stillWatchingAfter keyboardPauseShowsControls
  instantPlay autoNextStreamOnStall autoNextStreamOnStallSec seasonSourceLock
  streamFilterLevel streamMinQuality streamMaxQuality streamHideCinema streamSeasonPacks
  streamMaxSizeGb streamPreferHdr animePreferImdbStreams streamSort sourceSort streamPriority
  fullStreamDescription pickerLayout pickerModernSort pickerModernBackdrop pickerShowFilename
  customStreamFilters activeStreamFilterId addonTimeoutSec
  subFontSize subFontColor subBorderColor subBorderSize subMarginY subAlignX subAssOverride
  subAssNormalizeSize subStyle subBold subBoxOpacity subBoxColor subOpacity subLineSpacing
  subProvidersEnabled subOffsetIndicatorEnabled subOffsetIndicatorPosition subOffsetIndicatorSize
  subLiftAboveControls subHideSdh secondarySubLang subSecondaryPlacement subSecondaryScale
  subtitleAutoSync preferEmbeddedSubs subtitleAutoUpgrade subtitlePreselect trackBlockWords
  forcedSubsWhenNativeAudio sublingInPlayer sublingKeysFirst
  anilistAutoSync malAutoSync anilistCountRewatches malCountRewatches anilistBlurComments
  showAnilistComments anilistSyncIndicator malSyncIndicator syncIndicatorPosition
  simklEnableUserRatings simklGranularFilters simklHomeRailsEnabled simklUpNextRailEnabled
  simklTrendingRailEnabled simklScrobbleEnabled publicmetadbScrobbleEnabled
  pauseListStatusOnPause animeFavoriteGenres animeExcludeOrigins animeHideWatchedPicks
  animeAnilistRowsHidden animeMalRowsHidden calendarSource calendarPosterSize customCalendar
  sportsShowOdds sportsMainSports sportsHideScores sportsTeamReminders
  mangaEnabled mangaChapterAlerts gameAgeRatingAgency gameArtworkSelection gameArtworkScreenshots
  gameArtworkCoverIcon songCardStyle songCardDetails musicSeekThumb musicSeekThumbHover
  musicSpeedPresets togetherShareCursors togetherGuestsPick togetherHostOnlyControls
  togetherDropPolicy bigPictureMosaic bigPictureBackdropZoom screensaver screensaverDelayMin
  wrappedButton navIconAnimations`.split(/\s+/) as Array<keyof Settings>;

export const SHARED_SETTINGS: readonly (keyof Settings)[] = NAMES;

type Rows = Settings["homeRows"];

/** Own collections can hold the address of an add-on, and that can hold a key. */
function outward(name: keyof Settings, value: unknown): Json {
  if (name !== "homeRows") return (value ?? null) as Json;
  const { customSources: _kept, ...rest } = value as Rows;
  return rest as unknown as Json;
}

function inward(name: keyof Settings, value: Json, settings: Settings): unknown {
  return name === "homeRows"
    ? { ...(value as object), customSources: settings.homeRows.customSources }
    : value;
}

const kind = (value: unknown): string =>
  value === null ? "null" : Array.isArray(value) ? "list" : typeof value;

/** A second look at what leaves this device, whatever the list above says. */
const hasAddress = (value: Json): boolean => /:\/\//.test(JSON.stringify(value) ?? "");

/** One line for all of them: what is as it started is simply not there. */
export function settingsLine(
  settings: () => Settings,
  update: (patch: Partial<Settings>) => void,
): SyncLine {
  const own = (name: keyof Settings): Json => outward(name, settings()[name]);
  const withheld = (key: string): boolean => {
    const name = key.slice(PREFIX.length) as keyof Settings;
    return !NAMES.includes(name) || hasAddress(own(name));
  };
  return {
    key: PREFIX,
    read: () => {
      const held: Record<string, Json> = {};
      for (const name of NAMES) {
        const value = own(name);
        if (hasAddress(value)) continue;
        if (canonical(value) !== canonical(outward(name, DEFAULT[name])))
          held[PREFIX + name] = value;
      }
      return held;
    },
    away: withheld,
    write: (changes) => {
      const patch: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(changes)) {
        const name = key.slice(PREFIX.length) as keyof Settings;
        if (!NAMES.includes(name)) continue;
        const start = DEFAULT[name];
        if (value === null) patch[name] = inward(name, outward(name, start), settings());
        // A setting without a value of its own at the start says nothing about its kind.
        else if (start == null || kind(value) === kind(start))
          patch[name] = inward(name, value, settings());
      }
      if (Object.keys(patch).length > 0) update(patch as Partial<Settings>);
    },
  };
}
