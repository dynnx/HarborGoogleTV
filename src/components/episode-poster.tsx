import { useEffect, useState, type ComponentProps } from "react";
import { Poster } from "@/components/poster";
import type { StillAbout } from "@/lib/episode-still-backup";
import { useBackupStill } from "@/lib/use-backup-still";

/** A Poster for an episode. Cinemeta names a picture for every episode whether it has one or not,
 * so a dead address is replaced by one from another source, and failing that by the dimmed backdrop. */
export function EpisodePoster({
  about,
  backdrop,
  src,
  onError,
  ...rest
}: ComponentProps<typeof Poster> & {
  about?: StillAbout | null;
  backdrop?: string | null;
}) {
  const [dead, setDead] = useState<string[]>([]);
  const missing = !src || dead.includes(src);
  const backup = useBackupStill(about, missing);
  const spare = backup && !dead.includes(backup) ? backup : undefined;
  const bed = missing && backup !== undefined && !spare ? (backdrop ?? undefined) : undefined;
  const shown = missing ? (spare ?? bed ?? src) : src;

  useEffect(() => {
    // They may have failed only because the connection was gone.
    const again = () => setDead([]);
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, []);

  return (
    <div className={bed ? "opacity-45" : undefined}>
      <Poster
        {...rest}
        src={shown}
        onError={() => {
          if (shown && shown !== bed) {
            setDead((list) => (list.includes(shown) ? list : [...list, shown]));
          }
          if (shown === src) onError?.();
        }}
      />
    </div>
  );
}
