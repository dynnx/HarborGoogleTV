import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { anyTabLocked, fillHiddenTabs, type HiddenTabs, type LockableTab } from "./lockable-tabs";
import { hashProfilePassword, rememberProfilePin, verifyProfilePassword } from "./profile-password";
import { verifyNuvioPin } from "./nuvio/nuvio-profiles";
import { useProfiles } from "./profiles";

export { LOCKABLE_TABS, type LockableTab, type HiddenTabs } from "./lockable-tabs";

type ParentalValue = {
  hasPin: boolean;
  /** There are tabs to lock, and a PIN to open them again. */
  canLock: boolean;
  locked: boolean;
  hiddenTabs: HiddenTabs;
  setTabHidden: (tab: LockableTab, hidden: boolean) => void;
  setPin: (pin: string) => Promise<void>;
  clearPin: () => void;
  lock: () => void;
  unlock: (pin: string) => Promise<boolean>;
};

const Ctx = createContext<ParentalValue | null>(null);

export function ParentalProvider({ children }: { children: ReactNode }) {
  const { activeProfile, updateProfile, sessionUnlockedIds } = useProfiles();

  const hiddenTabs: HiddenTabs = useMemo(
    () => fillHiddenTabs(activeProfile?.lockedTabs),
    [activeProfile?.id, activeProfile?.lockedTabs],
  );
  const hasPin = !!activeProfile?.passwordHash;
  const hasAnyLocked = anyTabLocked(activeProfile?.lockedTabs);
  const wantsLock = hasPin && hasAnyLocked;

  const [sessionUnlockedFor, setSessionUnlockedFor] = useState<string | null>(null);
  // Opening a profile with its PIN unlocks its tabs too, until they are locked again by hand.
  const [relocked, setRelocked] = useState(false);
  useEffect(() => {
    setSessionUnlockedFor(null);
    setRelocked(false);
  }, [activeProfile?.id]);

  const loginUnlocked = !relocked && !!activeProfile && sessionUnlockedIds.has(activeProfile.id);
  const locked = wantsLock && sessionUnlockedFor !== activeProfile?.id && !loginUnlocked;

  const setTabHidden = useCallback(
    (tab: LockableTab, hidden: boolean) => {
      if (!activeProfile) return;
      const next: HiddenTabs = { ...fillHiddenTabs(activeProfile.lockedTabs), [tab]: hidden };
      const stillAny = anyTabLocked(next);
      updateProfile(activeProfile.id, { lockedTabs: stillAny ? next : null });
    },
    [activeProfile, updateProfile],
  );

  const setPin = useCallback(
    async (pin: string) => {
      if (!activeProfile) return;
      const hash = await hashProfilePassword(pin);
      if (!activeProfile.id.startsWith("nuvio-")) rememberProfilePin(activeProfile.id, pin);
      updateProfile(activeProfile.id, { passwordHash: hash });
      setSessionUnlockedFor(activeProfile.id);
    },
    [activeProfile, updateProfile],
  );

  const clearPin = useCallback(() => {
    if (!activeProfile) return;
    rememberProfilePin(activeProfile.id, null);
    updateProfile(activeProfile.id, { passwordHash: null });
    setSessionUnlockedFor(activeProfile.id);
  }, [activeProfile, updateProfile]);

  const lock = useCallback(() => {
    setRelocked(true);
    setSessionUnlockedFor(null);
  }, []);

  const unlock = useCallback(
    async (pin: string) => {
      if (!activeProfile?.passwordHash) {
        setSessionUnlockedFor(activeProfile?.id ?? null);
        return true;
      }
      let ok = false;
      if (activeProfile.id.startsWith("nuvio-")) {
        const slot = parseInt(activeProfile.id.replace("nuvio-", ""), 10);
        const res = await verifyNuvioPin(slot, pin);
        ok = res.unlocked;
      } else {
        ok = await verifyProfilePassword(pin, activeProfile.passwordHash);
      }
      if (ok) {
        setSessionUnlockedFor(activeProfile.id);
        return true;
      }
      return false;
    },
    [activeProfile],
  );

  const value = useMemo<ParentalValue>(
    () => ({
      hasPin,
      canLock: wantsLock,
      locked,
      hiddenTabs,
      setTabHidden,
      setPin,
      clearPin,
      lock,
      unlock,
    }),
    [hasPin, wantsLock, locked, hiddenTabs, setTabHidden, setPin, clearPin, lock, unlock],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Whether a page is behind the PIN right now. Never without a PIN. */
export function useTabLocked(tab: LockableTab): boolean {
  const { locked, hiddenTabs } = useParental();
  return locked && hiddenTabs[tab];
}

export function useParental() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useParental outside ParentalProvider");
  return v;
}
