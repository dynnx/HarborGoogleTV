import { useEffect, useRef, useState } from "react";
import { Globe } from "lucide-react";
import { useSettings } from "@/lib/settings";
import type { ParsedInvite } from "@/lib/together/invite";
import { HARBOR_PUBLIC_RELAY, isPublicRelay } from "@/lib/together/relay-version";
import { checkRelay, interpretRoomEntry, relayHost } from "@/lib/together/room-entry";
import { useBpT } from "../bp-i18n";
import { BpOnboardField } from "../onboarding/bp-onboard-field";
import { HowItWorks } from "./bp-together-aside";
import {
  ActionRow,
  PROBLEM,
  TogetherAction,
  TogetherPage,
  TogetherTile,
} from "./bp-together-parts";

/** Rooms need somewhere to meet. Nothing is contacted until the viewer picks one. */
export function BpTogetherRelay({
  onInvite,
  onDone,
}: {
  onInvite: (invite: ParsedInvite) => void;
  onDone: () => void;
}) {
  const t = useBpT();
  const { settings, update } = useSettings();
  const current = settings.togetherRelayUrl;
  const [draft, setDraft] = useState(current && !isPublicRelay(current) ? current : "");
  const [checking, setChecking] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const save = async (url: string) => {
    if (checking) return;
    setChecking(url);
    setProblem(null);
    const result = await checkRelay(url);
    if (!alive.current) return;
    setChecking(null);
    if (!result.ok) {
      setProblem(
        t("No answer from {host}. Check the address and your connection, then try again.", {
          host: relayHost(url),
        }),
      );
      return;
    }
    update({ togetherRelayUrl: url });
    onDone();
  };

  const saveTyped = () => {
    const entry = interpretRoomEntry(draft);
    if (entry.kind === "invite") onInvite(entry.invite);
    else if (entry.kind === "relay") void save(entry.url);
    else setProblem(t("Type a relay address (wss://…) or an invite link."));
  };

  return (
    <TogetherPage
      title={t("Watch together")}
      body={t(
        "Rooms run on a small relay. Use Harbor's public one, or the relay you deployed from Harbor on your computer.",
      )}
      aside={<HowItWorks />}
    >
      <div data-bp-row data-bp-rail-row={0} style={{ paddingInline: 0, marginInline: 0 }}>
        <TogetherTile
          icon={<Globe size={26} strokeWidth={1.9} className="shrink-0" />}
          title={t("Use Harbor's public relay")}
          note={
            checking === HARBOR_PUBLIC_RELAY
              ? t("Checking…")
              : t("Run by Harbor for everyone. It passes on play, pause and chat, never video.")
          }
          value={isPublicRelay(current) ? t("In use") : undefined}
          autofocus
          restoreKey="together:public-relay"
          onPress={() => void save(HARBOR_PUBLIC_RELAY)}
        />
      </div>
      <div data-bp-rail-row={1} className="mt-[clamp(10px,1.8vh,24px)]">
        <BpOnboardField
          label={t("Your own relay")}
          value={draft}
          placeholder="wss://your-relay.workers.dev"
          onChange={(next) => {
            setDraft(next);
            setProblem(null);
          }}
          onSubmit={saveTyped}
        />
      </div>
      <ActionRow index={2}>
        <TogetherAction
          primary
          label={checking && checking !== HARBOR_PUBLIC_RELAY ? t("Checking…") : t("Save and test")}
          disabled={checking !== null || !draft.trim()}
          restoreKey="together:save-relay"
          onPress={saveTyped}
        />
        {current && <TogetherAction label={t("Cancel")} onPress={onDone} />}
      </ActionRow>
      <p role="status" className={`${PROBLEM} min-h-[1.5em]`}>
        {problem}
      </p>
    </TogetherPage>
  );
}
