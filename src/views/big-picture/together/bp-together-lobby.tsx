import { Keyboard, Plus, Radio, Undo2 } from "lucide-react";
import { useSettings } from "@/lib/settings";
import { useTogether } from "@/lib/together/provider";
import { isPublicRelay } from "@/lib/together/relay-version";
import { relayHost } from "@/lib/together/room-entry";
import { useBpT } from "../bp-i18n";
import { HowItWorks } from "./bp-together-aside";
import { RoomName } from "./bp-together-name";
import { HEADING, ROW_FLUSH, TogetherPage, TogetherTile } from "./bp-together-parts";

const ICON = { size: 26, strokeWidth: 2, className: "shrink-0" } as const;

export function BpTogetherLobby({ onCode, onRelay }: { onCode: () => void; onRelay: () => void }) {
  const t = useBpT();
  const { settings } = useSettings();
  const { startSession, rejoinOffer, acceptRejoin } = useTogether();
  const relay = settings.togetherRelayUrl;
  let rows = 0;
  return (
    <TogetherPage
      title={t("Watch together")}
      body={t(
        "Everyone plays the title on their own device and Harbor keeps the picture in step. Play, pause and seek are shared with the room.",
      )}
      aside={<HowItWorks />}
    >
      {rejoinOffer && (
        <div data-bp-row data-bp-rail-row={rows++} style={ROW_FLUSH}>
          <TogetherTile
            icon={<Undo2 {...ICON} />}
            title={t("Rejoin {code}", { code: rejoinOffer.room })}
            note={
              rejoinOffer.media
                ? t("You were watching {title} there.", { title: rejoinOffer.media.name })
                : t("The room you were in a moment ago.")
            }
            autofocus
            restoreKey="together:rejoin"
            onPress={acceptRejoin}
          />
        </div>
      )}
      <div data-bp-row data-bp-rail-row={rows++} style={ROW_FLUSH}>
        <TogetherTile
          icon={<Plus {...ICON} />}
          title={t("Start a room")}
          note={t("You get a code to give to your friends.")}
          autofocus={!rejoinOffer}
          restoreKey="together:start"
          onPress={() => void startSession()}
        />
      </div>
      <div data-bp-row data-bp-rail-row={rows++} style={ROW_FLUSH}>
        <TogetherTile
          icon={<Keyboard {...ICON} />}
          title={t("Join with a code")}
          note={t("Six letters and digits, shown on the screen of whoever started the room.")}
          restoreKey="together:code"
          onPress={onCode}
        />
      </div>
      <h2 className={HEADING}>{t("Relay")}</h2>
      <div data-bp-row data-bp-rail-row={rows++} style={ROW_FLUSH}>
        <TogetherTile
          icon={<Radio {...ICON} />}
          title={isPublicRelay(relay) ? t("Harbor's public relay") : t("Your own relay")}
          note={t("Friends need the same relay. An invite link sets it for them.")}
          value={relayHost(relay)}
          restoreKey="together:relay"
          onPress={onRelay}
        />
      </div>
      <div data-bp-rail-row={rows++} className="mt-[clamp(6px,1.2vh,16px)]">
        <RoomName />
      </div>
    </TogetherPage>
  );
}
