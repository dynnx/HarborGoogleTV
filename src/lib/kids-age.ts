import { useCallback, useEffect, useSyncExternalStore } from "react";
import { isNuvioProviderActive } from "./active-profile-id";
import { DEFAULT_KID, useProfiles, type Profile } from "./profiles";

export const KIDS_AGES = [3, 5, 7, 9, 12] as const;
export type KidsAge = (typeof KIDS_AGES)[number];

// A kid's own profile says how old they are. This is the choice for everybody else
// on this device, and once was the only one Big Picture had.
const KEY = "harbor.kids.age";
const ADOPTED_KEY = "harbor.kids.age.adopted";
const listeners = new Set<() => void>();

function stored(): KidsAge | null {
  try {
    const raw = Number(localStorage.getItem(KEY));
    return KIDS_AGES.find((age) => age === raw) ?? null;
  } catch {
    return null;
  }
}

function store(age: KidsAge): void {
  try {
    localStorage.setItem(KEY, String(age));
  } catch {
    /* the choice lasts until the page is left */
  }
  for (const listener of listeners) listener();
}

/** Kid profiles that never had an age chosen, and so showed the device's choice in Big Picture. */
export function kidsToAdopt(
  profiles: ReadonlyArray<Pick<Profile, "id" | "kid">>,
  chosen: number | null,
): string[] {
  if (chosen === null || chosen === DEFAULT_KID.age) return [];
  return profiles
    .filter((p) => p.kid?.age === DEFAULT_KID.age && !p.id.startsWith("nuvio-"))
    .map((p) => p.id);
}

/**
 * The age the kids' pages are for. `setAge` is null where only a parent may change it:
 * a kid's profile with a parent PIN.
 */
export function useKidsAge(): { age: number; setAge: ((age: KidsAge) => void) | null } {
  const { profiles, activeProfile, updateProfile } = useProfiles();
  const device = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    stored,
    () => null,
  );

  useEffect(() => {
    if (device === null || localStorage.getItem(ADOPTED_KEY)) return;
    localStorage.setItem(ADOPTED_KEY, "1");
    for (const id of kidsToAdopt(profiles, device)) {
      const kid = profiles.find((p) => p.id === id)?.kid;
      if (kid) updateProfile(id, { kid: { ...kid, age: device } });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const id = activeProfile?.id;
  // A Nuvio profile has no place for an age, so it keeps to the device's choice.
  const onNuvio = isNuvioProviderActive() || !!id?.startsWith("nuvio-");
  const kid = (!onNuvio && activeProfile?.kid) || null;
  const setAge = useCallback(
    (age: KidsAge) => {
      if (id && kid) updateProfile(id, { kid: { ...kid, age } });
      else store(age);
    },
    [id, kid, updateProfile],
  );
  return {
    age: kid ? kid.age : (device ?? DEFAULT_KID.age),
    setAge: activeProfile?.kid?.parentPinHash ? null : setAge,
  };
}

/** Under seven: films rated G, and shows made for children only. */
export function kidsCap(age: number): { movie: "G" | "PG"; kidsGenreTv: boolean } {
  return age < 7 ? { movie: "G", kidsGenreTv: true } : { movie: "PG", kidsGenreTv: false };
}
