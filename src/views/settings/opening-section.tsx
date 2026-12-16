import { useEffect, useState } from "react";
import { systemUnlockAvailable } from "@/components/app-lock";
import { Dropdown } from "@/components/dropdown";
import { useT } from "@/lib/i18n";
import { useParental } from "@/lib/parental";
import { useSettings } from "@/lib/settings";
import { START_PAGES, startPageOf, type StartPage } from "@/lib/start-page";
import { Section, ToggleRow } from "./shared";
import { SRow } from "./ui";

/** What happens when Harbor opens: the page it starts on, and whether it asks who is there. */
export function OpeningSection() {
  const t = useT();
  const { settings, update } = useSettings();
  const { hasPin } = useParental();
  const [system, setSystem] = useState(false);
  useEffect(() => {
    void systemUnlockAvailable().then(setSystem);
  }, []);
  return (
    <Section title={t("When Harbor opens")}>
      <SRow
        title={t("Open Harbor on")}
        description={t("The page you see first.")}
        trailing={
          <Dropdown
            className="w-48 max-w-full"
            value={startPageOf(settings.startPage)}
            onChange={(page) => update({ startPage: page as StartPage })}
            ariaLabel={t("Open Harbor on")}
            options={START_PAGES.map((page) => ({ value: page.key, label: t(page.label) }))}
          />
        }
      />
      <ToggleRow
        label={t("Lock Harbor")}
        sub={
          system
            ? t("Asks for Touch ID, your password or your profile's PIN when Harbor opens.")
            : hasPin
              ? t("Asks for your profile's PIN when Harbor opens.")
              : t("Give your profile a PIN first.")
        }
        value={settings.appLock && (system || hasPin)}
        onChange={(appLock) => {
          if (!appLock || system || hasPin) update({ appLock });
        }}
      />
    </Section>
  );
}
