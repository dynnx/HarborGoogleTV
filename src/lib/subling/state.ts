import { useSyncExternalStore } from "react";

function flag() {
  let on = false;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  return {
    set(next: boolean) {
      if (on === next) return;
      on = next;
      for (const listener of listeners) listener();
    },
    use: () =>
      useSyncExternalStore(
        subscribe,
        () => on,
        () => false,
      ),
  };
}

const line = flag();
const engine = flag();

/** Subling draws the subtitle over the video, so Harbor's own steps aside. */
export const setSublingLineShown = line.set;
export const useSublingLineShown = line.use;

/** Starts Subling's background (dictionaries, words, cards, sync). It stays on until Harbor quits. */
export const startSublingEngine = () => engine.set(true);
export const useSublingEngineWanted = engine.use;
