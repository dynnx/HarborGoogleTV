import { useEffect, useState } from "react";
import { backupStill, type StillAbout } from "./episode-still-backup";

/** Undefined while asking, null when nobody has one. Asks only once `wanted`. */
export function useBackupStill(
  about: StillAbout | null | undefined,
  wanted: boolean,
): string | null | undefined {
  const { imdb, season, episode, aired } = about ?? {};
  const key = `${imdb}:${season}:${episode}:${aired}`;
  const [found, setFound] = useState<{ key: string; url: string | null }>();
  useEffect(() => {
    if (!wanted || !imdb || season == null || episode == null) return;
    let alive = true;
    void backupStill({ imdb, season, episode, aired })
      .catch(() => null)
      .then((url) => {
        if (alive) setFound({ key, url });
      });
    return () => {
      alive = false;
    };
  }, [wanted, key]);
  if (!about?.imdb) return null;
  return found?.key === key ? found.url : undefined;
}
