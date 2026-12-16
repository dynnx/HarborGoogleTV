import type { ReactNode } from "react";
import { exitBigPicture } from "@/lib/big-picture";
import { useT } from "@/lib/i18n";
import { useTabLocked, type LockableTab } from "@/lib/parental";
import { BpPageMessage } from "./bp-page-message";

/** The PIN is typed on the desktop screens, so a locked page points there. */
export function BpLocked({ tab, children }: { tab: LockableTab; children: ReactNode }) {
  const t = useT();
  if (!useTabLocked(tab)) return <>{children}</>;
  return (
    <BpPageMessage
      title={t("This page is locked")}
      body={t("Leave Big Picture and enter this profile's PIN to open it.")}
      action={t("Leave Big Picture")}
      onAction={exitBigPicture}
    />
  );
}
