import { useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  forgetLinkDevice,
  linkDevices,
  linkEnabled,
  setLinkEnabled,
  subscribeLinkDevices,
  updateLinkDevice,
} from "@/lib/tv-link/devices";
import { linkAvailable, linkName, linkStatus, subscribeLinkStatus } from "@/lib/tv-link/port";
import { setThemeFollows, subscribeThemeFollows, themeFollows } from "@/lib/tv-link/theme-host";
import type { LinkDevice } from "@/lib/tv-link/types";
import { BpActionRow } from "../bp-action-row";
import { BpConfirm } from "../bp-confirm";
import { BODY, TITLE } from "../bp-connect-parts";
import { useBpT } from "../bp-i18n";

const HEADING =
  "mt-[clamp(10px,1.8vh,24px)] text-[clamp(11px,1.5vh,17px)] font-bold uppercase tracking-[0.18em] text-ink-subtle [[data-bp-studio]_&]:text-[clamp(16px,2.35vh,26px)] [[data-bp-studio]_&]:font-semibold [[data-bp-studio]_&]:normal-case [[data-bp-studio]_&]:tracking-normal [[data-bp-studio]_&]:text-ink";

/** The two ways to use a phone with this television, and the iPhones it knows. */
export function BpPhone() {
  const t = useBpT();
  const devices = useSyncExternalStore(subscribeLinkDevices, linkDevices, linkDevices);
  const enabled = useSyncExternalStore(subscribeLinkDevices, linkEnabled, linkEnabled);
  const follows = useSyncExternalStore(subscribeThemeFollows, themeFollows, themeFollows);
  const status = useSyncExternalStore(subscribeLinkStatus, linkStatus, linkStatus);
  const [forgetting, setForgetting] = useState<LinkDevice | null>(null);
  const root = document.querySelector("[data-bp-root]");
  const available = linkAvailable();

  const note = !available
    ? t("Only Harbor installed on a TV can be found by the iPhone app.")
    : !enabled
      ? t("Off. iPhones can't find this TV.")
      : status === "failed"
        ? t("This TV couldn't be announced on your Wi-Fi. Turn this off and on to try again.")
        : t("On the iPhone, open TV remote and choose “{name}”. Both need the same Wi-Fi.", {
            name: linkName(),
          });

  return (
    <div className="relative flex h-full flex-col pt-[var(--bp-page-top)]">
      <div
        data-bp-scroll-y
        className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-[var(--bp-gutter)] pb-[calc(var(--bp-hint-h)+24px)] pt-[14px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div className="flex flex-col gap-[clamp(8px,1.1vh,15px)]">
          <div className="flex flex-col gap-[6px] pb-[clamp(8px,1.2vh,16px)]">
            <h1 className={TITLE}>{t("Phone remote")}</h1>
            <p className={`${BODY} max-w-[72ch] text-ink-subtle`}>
              {t("Pick what plays, control it and type from your phone.")}
            </p>
          </div>
          <BpActionRow
            index={0}
            restoreKey="phone:web"
            name={t("Any phone")}
            note={t("Scan a code with the camera. Opens in the browser, nothing to install.")}
            action={t("Show code")}
            onPress={() => window.dispatchEvent(new CustomEvent("bp:phone-typing"))}
          />
          <BpActionRow
            index={1}
            restoreKey="phone:app"
            name={t("Harbor on iPhone")}
            note={note}
            action={available ? (enabled ? t("Turn off") : t("Turn on")) : ""}
            busy={!available}
            onPress={() => setLinkEnabled(!enabled)}
          />
          {devices.length > 0 && (
            <>
              <h2 className={HEADING}>{t("Paired iPhones")}</h2>
              {devices.map((device, i) => [
                <BpActionRow
                  key={device.id}
                  index={2 + 3 * i}
                  restoreKey={`phone:${device.id}`}
                  name={device.name}
                  note={t("Paired {date}", {
                    date: new Date(device.pairedAt).toLocaleDateString(),
                  })}
                  action={t("Forget")}
                  onPress={() => setForgetting(device)}
                />,
                <BpActionRow
                  key={`${device.id}:sync`}
                  index={3 + 3 * i}
                  restoreKey={`phone:${device.id}:sync`}
                  name={t("Keep in sync")}
                  note={
                    device.syncedAt
                      ? t("Last synced {when}", {
                          when: new Date(device.syncedAt).toLocaleString(undefined, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          }),
                        })
                      : t("Teams, channels, lists and reading choices stay the same on both.")
                  }
                  action={device.sync === false ? t("Turn on") : t("Turn off")}
                  onPress={() => updateLinkDevice(device.id, { sync: device.sync === false })}
                />,
                device.key && device.sync !== false ? (
                  <BpActionRow
                    key={`${device.id}:gives`}
                    index={4 + 3 * i}
                    restoreKey={`phone:${device.id}:gives`}
                    name={t("Give it channel lists and keys")}
                    note={t(
                      "Only for an iPhone of your own. It can then use the logins saved here. They travel sealed.",
                    )}
                    action={device.gives ? t("Turn off") : t("Turn on")}
                    onPress={() => updateLinkDevice(device.id, { gives: !device.gives })}
                  />
                ) : null,
              ])}
              <BpActionRow
                index={2 + 3 * devices.length}
                restoreKey="phone:theme"
                name={t("Use the same theme on all devices")}
                note={t("Follows the theme you pick on your linked devices. Turn it on there too.")}
                action={follows ? t("Turn off") : t("Turn on")}
                onPress={() => setThemeFollows(!follows)}
              />
            </>
          )}
        </div>
      </div>
      {forgetting &&
        root &&
        createPortal(
          <BpConfirm
            title={t("Forget {name}?", { name: forgetting.name })}
            body={t("It can't control this TV until it is paired again.")}
            cancelLabel={t("Cancel")}
            confirmLabel={t("Forget")}
            onCancel={() => setForgetting(null)}
            onConfirm={() => {
              forgetLinkDevice(forgetting.id);
              setForgetting(null);
            }}
          />,
          root,
        )}
    </div>
  );
}
