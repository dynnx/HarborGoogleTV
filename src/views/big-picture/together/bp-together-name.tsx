import { useEffect, useState } from "react";
import { isNuvioProviderActive } from "@/lib/nuvio/nuvio-client";
import { useProfiles } from "@/lib/profiles";
import { useSettings } from "@/lib/settings";
import { useTogether } from "@/lib/together/provider";
import { useBpT } from "../bp-i18n";
import { BpOnboardField } from "../onboarding/bp-onboard-field";
import { NOTE } from "./bp-together-parts";

/** ProfileIdentitySync puts the profile's name back over any other, so a field would do nothing. */
function useNameFromProfile(): boolean {
  const { activeProfile } = useProfiles();
  const { settings } = useSettings();
  if (settings.accountProvider === "nuvio" || isNuvioProviderActive()) return false;
  return !!activeProfile?.name && !activeProfile.kid;
}

/** The name goes to the room when the viewer is done with the field, not on every letter. */
export function RoomName() {
  const t = useBpT();
  const { displayName, setDisplayName } = useTogether();
  const fromProfile = useNameFromProfile();
  const [draft, setDraft] = useState(displayName);
  useEffect(() => setDraft(displayName), [displayName]);
  if (fromProfile)
    return (
      <p className={NOTE}>
        {t("Others see you as {name}, the name of your profile.", { name: displayName })}
      </p>
    );
  const commit = () => {
    const name = draft.trim().slice(0, 32);
    if (!name) setDraft(displayName);
    else if (name !== displayName) setDisplayName(name);
  };
  return (
    <div onBlur={commit}>
      <BpOnboardField
        label={t("Your name in the room")}
        value={draft}
        placeholder={t("Your name")}
        onChange={setDraft}
        onSubmit={commit}
      />
    </div>
  );
}
