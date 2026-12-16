import { Lock } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ParentalPinModal } from "@/components/parental-pin-modal";
import { useT } from "@/lib/i18n";
import { LOCKABLE_TABS } from "@/lib/lockable-tabs";
import { useParental, useTabLocked, type LockableTab } from "@/lib/parental";

/**
 * Keeps a page behind the profile's PIN however it was reached: menus hide or lock their
 * own entry, but links, search and the start page lead here too.
 */
export function ParentalGate({ tab, children }: { tab: LockableTab; children: ReactNode }) {
  const t = useT();
  const { unlock } = useParental();
  const locked = useTabLocked(tab);
  const [asking, setAsking] = useState(false);
  if (!locked) return <>{children}</>;
  const reason = t("{page} is locked. Enter this profile's PIN to open it.", {
    page: t(LOCKABLE_TABS.find((one) => one.key === tab)?.label ?? ""),
  });
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-5 bg-canvas px-12 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-full border border-edge-soft bg-elevated/60 text-ink-muted">
        <Lock size={26} strokeWidth={1.8} aria-hidden />
      </span>
      <p className="max-w-[380px] text-[16px] leading-relaxed text-ink-muted">{reason}</p>
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="h-11 rounded-full bg-ink px-6 text-[14.5px] font-semibold text-canvas transition-opacity hover:opacity-90"
      >
        {t("Enter PIN")}
      </button>
      {asking && (
        <ParentalPinModal
          mode={{
            kind: "unlock",
            onCancel: () => setAsking(false),
            onUnlock: () => setAsking(false),
          }}
          verify={unlock}
          reason={reason}
        />
      )}
    </main>
  );
}
