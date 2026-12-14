import { useSyncExternalStore } from "react";

export const KIDS_AGES = [3, 5, 7, 9, 12] as const;
export type KidsAge = (typeof KIDS_AGES)[number];

const KEY = "harbor.kids.age";
const DEFAULT_AGE: KidsAge = 7;
const listeners = new Set<() => void>();

function read(): KidsAge {
  try {
    const stored = Number(localStorage.getItem(KEY));
    return KIDS_AGES.find((age) => age === stored) ?? DEFAULT_AGE;
  } catch {
    return DEFAULT_AGE;
  }
}

export function setKidsAge(age: KidsAge): void {
  try {
    localStorage.setItem(KEY, String(age));
  } catch {
    /* the choice lasts until the page is left */
  }
  for (const listener of listeners) listener();
}

export function useKidsAge(): KidsAge {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    read,
    () => DEFAULT_AGE,
  );
}

/** Under seven: films rated G, and shows made for children only. */
export function kidsCap(age: KidsAge): { movie: "G" | "PG"; kidsGenreTv: boolean } {
  return age < 7 ? { movie: "G", kidsGenreTv: true } : { movie: "PG", kidsGenreTv: false };
}
