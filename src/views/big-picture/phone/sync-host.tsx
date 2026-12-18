import { useEffect, useRef, useSyncExternalStore } from "react";
import { startCloudRunner, type CloudRunner } from "@/lib/cloud/runner";
import { cloudState, subscribeCloud } from "@/lib/cloud/session";
import { canReachGitHub } from "@/lib/cloud/send";
import { useProfiles } from "@/lib/profiles";
import { linkEnabled, subscribeLinkDevices } from "@/lib/tv-link/devices";
import { linkAvailable } from "@/lib/tv-link/port";
import { useLinkSync, type LinkSync } from "./use-link-sync";

let shared: LinkSync | null = null;
let runner: CloudRunner | null = null;
const watchers = new Set<() => void>();

function share(next: LinkSync | null): void {
  shared = next;
  watchers.forEach((notify) => notify());
}

const subscribe = (notify: () => void) => {
  watchers.add(notify);
  return () => void watchers.delete(notify);
};
const current = () => shared;

/** The one book of choices, for the iPhone link and for GitHub alike. Null until it is there. */
export function useSharedLinkSync(): LinkSync | null {
  return useSyncExternalStore(subscribe, current, current);
}

export async function syncWithGitHubNow(): Promise<void> {
  await runner?.now();
}

const signedInto = (): string | null => cloudState().user?.login ?? null;

/** Mount once, in front of everything that talks to other devices. Draws nothing. */
export function SyncHost() {
  const login = useSyncExternalStore(subscribeCloud, signedInto, signedInto);
  const linked = useSyncExternalStore(subscribeLinkDevices, linkEnabled, linkEnabled);
  const cloud = login !== null && canReachGitHub();
  return cloud || (linkAvailable() && linked) ? <OpenSyncHost login={cloud ? login : null} /> : null;
}

function OpenSyncHost({ login }: { login: string | null }) {
  const { activeId, activeProfile, pickerOpen } = useProfiles();
  const open = activeId != null && !pickerOpen && !activeProfile?.kid;
  const sync = useLinkSync(open);
  const opened = useRef(activeId);
  opened.current = activeId;

  useEffect(() => {
    share(sync);
    return () => share(null);
  }, [sync]);

  useEffect(() => {
    if (!login) return;
    const mine = startCloudRunner(() => ({
      profile: sync.cloud,
      activeId: () => opened.current,
      newId: () => crypto.randomUUID(),
    }));
    runner = mine;
    mine.soon();
    const stop = sync.cloud.subscribe(mine.changed);
    return () => {
      stop();
      mine.stop();
      if (runner === mine) runner = null;
    };
  }, [login, sync]);

  useEffect(() => {
    if (login) runner?.soon();
  }, [login, activeId, open]);

  return null;
}
