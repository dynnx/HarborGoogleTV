import { Check } from "lucide-react";
import { useT } from "@/lib/i18n";
import { SPORTS_HOME_ROWS } from "@/lib/sports/home-rows";
import "./personalize-rows.css";

export function SetupSwitch({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="sh-odds-option">
      <span>
        <strong className="sh-odds-option-heading">{title}</strong>
        <small>{description}</small>
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

/** What the Sports home shows: only followed teams or everything picked, and which rows. */
export function PersonalizeRows({
  hidden,
  onHidden,
  onlyMine,
  onOnlyMine,
}: {
  hidden: string[];
  onHidden: (rows: string[]) => void;
  onlyMine: boolean;
  onOnlyMine: (on: boolean) => void;
}) {
  const t = useT();
  return (
    <>
      <SetupSwitch
        title={t("Only my teams")}
        description={t(
          "Keep the Sports home to the teams you follow. Needs at least one followed team.",
        )}
        checked={onlyMine}
        onChange={onOnlyMine}
      />
      <details className="sh-row-options">
        <summary>
          <strong>{t("Rows on the Sports home")}</strong>
          <small>
            {t("{n} of {total} shown", {
              n:
                SPORTS_HOME_ROWS.length -
                hidden.filter((id) => SPORTS_HOME_ROWS.some((row) => row.id === id)).length,
              total: SPORTS_HOME_ROWS.length,
            })}
          </small>
        </summary>
        <div className="sh-league-options">
          {SPORTS_HOME_ROWS.map((row) => {
            const on = !hidden.includes(row.id);
            return (
              <button
                key={row.id}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  onHidden(on ? [...hidden, row.id] : hidden.filter((id) => id !== row.id))
                }
              >
                <span>{t(row.title)}</span>
                <span className="sh-check">{on && <Check size={16} />}</span>
              </button>
            );
          })}
        </div>
      </details>
    </>
  );
}
