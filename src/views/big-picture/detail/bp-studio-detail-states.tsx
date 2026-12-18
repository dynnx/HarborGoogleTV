import { Film } from "lucide-react";
import { useBpT } from "../bp-i18n";
import { BpsButton, BpsEmptyState, BpsSkeleton } from "../studio";

/** The shape of a title page while it loads. Go back keeps the remote somewhere to stand. */
export function BpStudioDetailLoading({ onBack }: { onBack: () => void }) {
  const t = useBpT();
  return (
    <div
      aria-busy
      className="flex h-full flex-col overflow-hidden pb-[var(--bp-hint-h)] pt-[var(--bp-page-top)]"
    >
      <span role="status" className="sr-only">
        {t("Loading...")}
      </span>
      <div className="flex min-h-[clamp(400px,62vh,820px)] items-end gap-[clamp(22px,2.4vw,48px)] px-[var(--bp-gutter)]">
        <BpsSkeleton
          className="shrink-0"
          style={{ width: "clamp(136px, 14.5vw, 260px)", aspectRatio: "2 / 3" }}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-[clamp(12px,2vh,24px)]">
          <BpsSkeleton className="h-[clamp(34px,5.8vh,64px)] w-[42%]" />
          <BpsSkeleton className="h-[clamp(15px,2.1vh,23px)] w-[30%]" />
          <div className="flex">
            <BpsButton onSelect={onBack} autofocus>
              {t("Go back")}
            </BpsButton>
          </div>
          <BpsSkeleton className="h-[clamp(15px,2.1vh,23px)] w-[62%]" />
          <BpsSkeleton className="h-[clamp(15px,2.1vh,23px)] w-[54%]" />
        </div>
      </div>
    </div>
  );
}

/** A title that could not be loaded. */
export function BpStudioDetailEmpty({ onBack }: { onBack: () => void }) {
  const t = useBpT();
  return (
    <div className="flex h-full items-center justify-center px-[var(--bp-gutter)]">
      <BpsEmptyState
        icon={<Film size={34} strokeWidth={1.7} />}
        title={t("Couldn't load this title.")}
        description={t(
          "Harbor couldn't reach the catalog servers. Check the connection and reopen Big Picture.",
        )}
        action={
          <BpsButton tone="primary" onSelect={onBack} autofocus>
            {t("Go back")}
          </BpsButton>
        }
      />
    </div>
  );
}
