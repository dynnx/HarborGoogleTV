import { useMemo } from "react";
import { buildInviteUrl, WEB_JOIN_BASE } from "@/lib/together/invite";
import { relayHost } from "@/lib/together/room-entry";
import { buildHandoffQr, QR_DARK, QR_LIGHT } from "@/lib/tv-handoff/handoff-qr";
import { useBpT } from "../bp-i18n";
import { NOTE } from "./bp-together-parts";

const STEPS = [
  "Start a room, or join one with the six-character code a friend gives you.",
  "Play a film or an episode. Everyone in the room is invited to it and picks their own stream.",
  "Play, pause and seek on any device moves the whole room.",
];

export function HowItWorks() {
  const t = useBpT();
  return (
    <ol className="flex flex-col gap-[clamp(14px,2.2vh,30px)] pt-[var(--bp-page-top)]">
      {STEPS.map((step, i) => (
        <li key={step} className="flex gap-[clamp(12px,1.1vw,22px)]">
          <span className="text-[clamp(15px,2.1vh,24px)] font-bold text-ink">{i + 1}</span>
          <span className={NOTE}>{t(step)}</span>
        </li>
      ))}
    </ol>
  );
}

/** The join link as a QR code. It opens Harbor's own join page, which hands over to the app. */
export function RoomInvite({ relayUrl, code }: { relayUrl: string; code: string }) {
  const t = useBpT();
  const qr = useMemo(
    () => buildHandoffQr(buildInviteUrl(relayUrl, code, WEB_JOIN_BASE)),
    [relayUrl, code],
  );
  return (
    <div className="flex flex-col gap-[clamp(10px,1.6vh,22px)]">
      {qr && (
        <svg
          viewBox={qr.viewBox}
          role="img"
          aria-label={t("Join link")}
          shapeRendering="crispEdges"
          className="aspect-square w-[min(100%,38vh)] rounded-[var(--bp-r-md)]"
        >
          <rect width={qr.extent} height={qr.extent} fill={QR_LIGHT} />
          <path d={qr.path} fill={QR_DARK} />
        </svg>
      )}
      <p className="text-[clamp(15px,2.1vh,24px)] font-semibold leading-snug text-ink">
        {t("Scan to join from a phone or a computer")}
      </p>
      <p className={NOTE}>
        {t("Or type {code} in Harbor, under Watch together. The room runs on {host}.", {
          code,
          host: relayHost(relayUrl),
        })}
      </p>
    </div>
  );
}
