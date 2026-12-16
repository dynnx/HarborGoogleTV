import { useMemo } from "react";
import { useProfiles } from "@/lib/profiles";
import { useSettings } from "@/lib/settings";
import { usePlaylists } from "./playlists-store";
import { offeredSuggestions, type LiveSuggestion } from "./suggestions";

/** The free channel lists still to offer this viewer. */
export function useLiveSuggestions(): LiveSuggestion[] {
  const { settings } = useSettings();
  const { activeProfile } = useProfiles();
  const playlists = usePlaylists();
  const kid = !!activeProfile?.kid;
  return useMemo(
    () => offeredSuggestions(settings.region, playlists, kid),
    [settings.region, playlists, kid],
  );
}
