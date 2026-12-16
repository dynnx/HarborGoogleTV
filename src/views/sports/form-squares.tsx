import { useT } from "@/lib/i18n";
import type { TeamOutcome } from "@/lib/sports/favourites";
import "./form-squares.css";

const LETTER = { win: "W", draw: "D", loss: "L" } as const;
const WORD = { win: "Won", draw: "Drew", loss: "Lost" } as const;

/** Recent results, oldest first, as lettered squares. */
export function FormSquares({ outcomes }: { outcomes: TeamOutcome[] }) {
  const t = useT();
  if (!outcomes.length) return null;
  return (
    <span
      className="sh-form"
      role="img"
      aria-label={`${t("Recent form")}: ${outcomes.map((outcome) => t(WORD[outcome])).join(", ")}`}
    >
      {outcomes.map((outcome, i) => (
        <i key={i} data-outcome={outcome} aria-hidden="true">
          {t(LETTER[outcome])}
        </i>
      ))}
    </span>
  );
}
