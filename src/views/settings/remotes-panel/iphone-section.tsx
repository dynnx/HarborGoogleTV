import { useSyncExternalStore } from "react";
import { useT } from "@/lib/i18n";
import {
  forgetLinkDevice,
  linkDevices,
  linkEnabled,
  setLinkEnabled,
  subscribeLinkDevices,
  updateLinkDevice,
} from "@/lib/tv-link/devices";
import { linkName, linkStatus, subscribeLinkStatus } from "@/lib/tv-link/port";
import { setThemeFollows, subscribeThemeFollows, themeFollows } from "@/lib/tv-link/theme-host";
import { ROW_DESC } from "../kit";
import { Section, ToggleRow } from "../shared";
import { SButton } from "../ui";

/** Harbor's iPhone app as this computer's remote, and the iPhones that may use it. */
export function IphoneSection() {
  const t = useT();
  const devices = useSyncExternalStore(subscribeLinkDevices, linkDevices, linkDevices);
  const enabled = useSyncExternalStore(subscribeLinkDevices, linkEnabled, linkEnabled);
  const follows = useSyncExternalStore(subscribeThemeFollows, themeFollows, themeFollows);
  const status = useSyncExternalStore(subscribeLinkStatus, linkStatus, linkStatus);

  return (
    <Section
      title={t("Harbor on iPhone")}
      subtitle={t(
        "Control this computer from the Harbor iPhone app: play, pause, send titles, and keep manga in step. Other Harbors at home can play things here too.",
      )}
    >
      <ToggleRow
        label={t("Let iPhones and other Harbors find this computer")}
        sub={t("Only on your own Wi-Fi, and only after typing the code this computer shows once.")}
        value={enabled}
        onChange={setLinkEnabled}
      />
      {enabled && status !== "off" && (
        <p role="status" className={`max-w-[70ch] ${ROW_DESC}`}>
          {status === "failed"
            ? t(
                "This computer couldn't be announced on your Wi-Fi. Turn this off and on to try again.",
              )
            : t("On the iPhone, open TV remote and choose “{name}”. Both need the same Wi-Fi.", {
                name: linkName(),
              })}
        </p>
      )}
      {devices.length > 0 && (
        <ul className="flex flex-col gap-2">
          {devices.map((device) => (
            <li key={device.id} className="flex flex-col gap-2 rounded-[10px] bg-elevated px-4 py-3">
              <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15.5px] font-medium text-ink">{device.name}</p>
                <p className="truncate text-[13px] text-ink-subtle">
                  {t("Paired {date}", { date: new Date(device.pairedAt).toLocaleDateString() })}
                </p>
              </div>
                <SButton variant="danger" onClick={() => forgetLinkDevice(device.id)}>
                  {t("Forget")}
                </SButton>
              </div>
              <ToggleRow
                label={t("Keep in sync")}
                sub={
                  device.syncedAt
                    ? t("Last synced {when}", {
                        when: new Date(device.syncedAt).toLocaleString(undefined, {
                          dateStyle: "medium",
                          timeStyle: "short",
                        }),
                      })
                    : t("Teams, channels, lists and reading choices stay the same on both.")
                }
                value={device.sync !== false}
                onChange={(on) => updateLinkDevice(device.id, { sync: on })}
              />
              {device.key && device.sync !== false && (
                <ToggleRow
                  label={t("Give it channel lists and keys")}
                  sub={t(
                    "Only for an iPhone of your own. It can then use the logins saved here. They travel sealed.",
                  )}
                  value={device.gives === true}
                  onChange={(on) => updateLinkDevice(device.id, { gives: on })}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {devices.length > 0 && (
        <ToggleRow
          label={t("Use the same theme on all devices")}
          sub={t(
            "Follows the theme you pick on your linked devices. Turn it on there too.",
          )}
          value={follows}
          onChange={setThemeFollows}
        />
      )}
    </Section>
  );
}
