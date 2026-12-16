import { useState } from "react";
import { useT } from "@/lib/i18n";
import { ownAppId, saveOwnAppId, type AppIdService } from "@/lib/own-app-ids";
import { SettingGroup, SettingRow } from "./kit";

/** For people who registered their own app with AniList or MyAnimeList. It counts from the next sign-in. */
export function OwnAppIdRow({ service }: { service: AppIdService }) {
  const t = useT();
  const [id, setId] = useState(() => ownAppId(service));
  return (
    <SettingGroup label={t("Your own app ID")}>
      <SettingRow
        label={t("App ID")}
        desc={
          service === "anilist"
            ? t(
                "Optional. Use an app you made at anilist.co/settings/developer, with https://anilist.co/api/v2/oauth/pin as its redirect. It is used the next time you connect; leave it empty for Harbor's.",
              )
            : t(
                "Optional. Use an app you made at myanimelist.net/apiconfig, of type Other. After signing in, paste the address of the page you land on. It is used the next time you connect; leave it empty for Harbor's.",
              )
        }
      >
        <input
          value={id}
          aria-label={t("App ID")}
          placeholder={t("Harbor's own")}
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => {
            setId(event.target.value);
            saveOwnAppId(service, event.target.value);
          }}
          className="h-10 w-64 rounded-xl border border-edge-soft bg-canvas/60 px-3 text-[13px] text-ink outline-none focus:border-edge"
        />
      </SettingRow>
    </SettingGroup>
  );
}
