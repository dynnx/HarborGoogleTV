import { Cast } from "lucide-react";
import type { PlayerCapabilities } from "@/lib/player/bridge";
import { castButtonState } from "@/lib/cast/system-cast";
import { isAndroid, isMacDesktop, isWeb } from "@/lib/platform";
import { useT } from "@/lib/i18n";
import { BigButton } from "./big-button";
import { withHotkey } from "./hotkey-label";

export function CastButton({
  onClick,
  capabilities,
}: {
  onClick: () => void;
  capabilities: PlayerCapabilities;
}) {
  const t = useT();
  const { enabled: supported, reason } = castButtonState(capabilities, {
    web: isWeb(),
    android: isAndroid(),
    macos: isMacDesktop(),
  });
  return (
    <BigButton
      onClick={onClick}
      ariaLabel={t("Cast")}
      tooltip={supported ? withHotkey(t("Cast to a device"), "playerCast") : t(reason)}
      disabled={!supported}
    >
      <Cast size={22} strokeWidth={1.9} />
    </BigButton>
  );
}
