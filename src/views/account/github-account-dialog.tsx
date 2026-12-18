import { useEffect } from "react";
import { SettingsModal } from "@/views/settings/kit";
import { useT } from "@/lib/i18n";
import { GitHubAccount } from "./github-account";

export function GitHubAccountDialog({
  onClose,
  returnFocus,
}: {
  onClose: () => void;
  returnFocus?: HTMLElement | null;
}) {
  const t = useT();
  useEffect(() => () => void (returnFocus?.isConnected && returnFocus.focus()), [returnFocus]);
  return (
    <SettingsModal open onClose={onClose} title={t("Your Harbor account")} width={560}>
      <GitHubAccount />
    </SettingsModal>
  );
}
