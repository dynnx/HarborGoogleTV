import { useSettings } from "@/lib/settings";
import { useBpStudio } from "./studio";

/**
 * Whether cards carry their stickers: New, In Cinema, dub, awards and the top ten ribbon. Off in
 * Studio until they are switched on under Appearance; every other look shows them as before.
 */
export function useBpCardLabels(): boolean {
  const { settings } = useSettings();
  return !useBpStudio() || settings.studioCardLabels;
}
