import { User } from "lucide-react";
import { pushBigPicture } from "@/lib/big-picture";
import type { HarborRankExplanation } from "@/lib/harbor-rank";
import { SFX } from "@/lib/sfx";
import { bpBoxCss, bpBoxPx, bpCardArt, type BpArtBox } from "./bp-art";
import { BpArt } from "./bp-art-img";
import { useBpT } from "./bp-i18n";
import { BpLeadTile } from "./bp-lead-tile";
import { BpsBadge, useBpStudio } from "./studio";

const TMDB_IMG = "https://image.tmdb.org/t/p/w342";
const BOX: BpArtBox = { min: 124, vw: 10, max: 196 };
const CELL = bpBoxCss(BOX);
const STUDIO_ART =
  "object-cover opacity-0 transition-opacity duration-[var(--bp-dur-slow)] data-[on=true]:opacity-100";

function BpPersonCell({ person }: { person: HarborRankExplanation }) {
  const t = useBpT();
  const studio = useBpStudio();
  const open = () => {
    SFX.click();
    pushBigPicture({ kind: "person", personId: person.id, name: person.name });
  };
  const line =
    person.majorAwardWins > 0
      ? t("{n} award wins", { n: person.majorAwardWins })
      : (person.topTitles?.[0]?.title ?? "");
  if (studio)
    return (
      <div className="flex shrink-0 flex-col" style={{ width: CELL }}>
        <button
          type="button"
          data-bp-focusable
          data-bp-tile
          data-bp-restore-key={`bp-person:${person.id}`}
          onClick={open}
          aria-label={person.name}
          className="relative grid w-full place-items-center overflow-hidden rounded-[var(--bp-r-md)] bg-[var(--bp-panel-2)]"
          style={{ aspectRatio: "2 / 3" }}
        >
          {person.profilePath ? (
            <BpArt
              src={bpCardArt(`${TMDB_IMG}${person.profilePath}`, bpBoxPx(BOX))}
              className={STUDIO_ART}
              onLoad={(e) => e.currentTarget.setAttribute("data-on", "true")}
            />
          ) : (
            <User size={30} className="text-ink-muted" strokeWidth={1.7} />
          )}
          <BpsBadge className="absolute start-[8px] top-[8px]">{person.rank}</BpsBadge>
        </button>
        <div aria-hidden className="mt-[clamp(9px,1.3vh,14px)] min-w-0 text-start leading-[1.35]">
          <div className="truncate text-[clamp(13.5px,1.95vh,21px)] font-medium text-ink">
            {person.name}
          </div>
          <div className="truncate text-[clamp(12.5px,1.75vh,19px)] text-ink-muted">{line}</div>
        </div>
      </div>
    );
  return (
    <button
      type="button"
      data-bp-focusable
      data-bp-tile
      data-bp-restore-key={`bp-person:${person.id}`}
      onClick={open}
      aria-label={person.name}
      className="flex shrink-0 flex-col overflow-hidden rounded-[var(--bp-r-md)] bg-[var(--bp-panel)] text-start transition-[transform,box-shadow] duration-[var(--bp-dur)] ease-[var(--bp-ease)]"
      style={{ width: CELL }}
    >
      <span
        className="relative flex w-full items-center justify-center overflow-hidden bg-[var(--bp-panel-2)]"
        style={{ aspectRatio: "2 / 3" }}
      >
        {person.profilePath ? (
          <BpArt
            src={bpCardArt(`${TMDB_IMG}${person.profilePath}`, bpBoxPx(BOX))}
            className="object-cover"
          />
        ) : (
          <User size={26} className="text-ink-subtle" strokeWidth={1.7} />
        )}
        <span
          data-bp-cell-rank
          className="absolute start-2 top-2 rounded-full bg-[var(--bp-void)]/85 px-2 py-0.5 text-[clamp(9.5px,1.2vh,13px)] font-bold tabular-nums text-ink"
        >
          {person.rank}
        </span>
      </span>
      <span className="flex w-full flex-col gap-0.5 p-[clamp(9px,0.9vw,15px)]">
        <span
          data-bp-cell-name
          className="line-clamp-1 w-full text-[clamp(11.5px,1.55vh,17.5px)] font-semibold leading-tight text-ink"
        >
          {person.name}
        </span>
        <span
          data-bp-cell-sub
          className="line-clamp-1 w-full text-[clamp(10px,1.3vh,14.5px)] font-medium leading-tight text-ink-subtle"
        >
          {line}
        </span>
      </span>
    </button>
  );
}

export function BpPeopleBand({ people }: { people: HarborRankExplanation[] }) {
  const t = useBpT();
  const studio = useBpStudio();
  if (people.length === 0) return null;

  return (
    <section data-bp-row data-bp-row-key="people" aria-label={t("Top People")} className="relative">
      <div
        data-bp-scroll-x
        className={`flex overflow-x-auto px-[var(--bp-gutter)] pb-[60px] -mb-[38px] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          studio
            ? "items-start gap-[var(--bp-track-gap)] pt-[clamp(12px,1.5vh,24px)]"
            : "items-stretch gap-[clamp(9px,0.85vw,17px)] pt-[clamp(22px,2.6vh,40px)]"
        }`}
      >
        {people.map((p) => (
          <BpPersonCell key={p.id} person={p} />
        ))}
        <BpLeadTile
          label={t("Start at number one")}
          action={t("Top People")}
          restoreKey="bp-lead:people"
          width={CELL}
          ratio="2 / 3"
          onSelect={() =>
            pushBigPicture({
              kind: "person",
              personId: people[0].id,
              name: people[0].name,
            })
          }
        />
      </div>
    </section>
  );
}
