import { User } from "lucide-react";
import { pushBigPicture } from "@/lib/big-picture";
import type { Meta } from "@/lib/cinemeta";
import type { MangaSummary } from "@/lib/manga/model";
import type { SearchPerson } from "@/lib/search";
import { SFX } from "@/lib/sfx";
import { BP_TILE_BOX, bpBoxCss, bpBoxPx, bpCardArt, type BpArtBox } from "../bp-art";
import { BpResultCard } from "../bp-result-card";
import { animeMeta } from "../bp-search-rows";
import { BpTile } from "../bp-tile";
import { BpsPosterCard, BpsWideCard, bpsFocus } from "../studio";
import type { BpSearchSection } from "../use-bp-search";
import type { BpCellHandlers } from "./bp-search-cells";
import type { BpGroupCell } from "./bp-search-group";
import { openManga } from "./bp-search-open";

const HEADSHOT = "https://image.tmdb.org/t/p/h632";
export const BP_STUDIO_PERSON_BOX: BpArtBox = { min: 100, vw: 9.4, max: 170 };
export const BP_STUDIO_TOP_WIDTH = "clamp(320px, 28vw, 560px)";

function TopMatch({
  meta,
  overview,
  onSelect,
}: {
  meta: Meta;
  overview?: string;
  onSelect: (m: Meta) => void;
}) {
  const facts = [
    meta.releaseInfo,
    meta.runtime,
    meta.genres?.slice(0, 2).join(", "),
    meta.imdbRating ? `★ ${meta.imdbRating}` : undefined,
  ].filter(Boolean);
  const text = overview ?? meta.description;
  return (
    <div className="flex items-center gap-[clamp(20px,2.2vw,44px)]">
      <div className="shrink-0" style={{ width: BP_STUDIO_TOP_WIDTH }}>
        <BpResultCard meta={meta} onSelect={onSelect} />
      </div>
      <div className="w-[clamp(300px,38vw,760px)] text-start">
        <h3 className="line-clamp-2 text-[clamp(22px,3.5vh,40px)] font-semibold leading-[1.2] tracking-[-0.01em] text-ink">
          {meta.name}
        </h3>
        {facts.length > 0 && (
          <p className="mt-[clamp(4px,0.8vh,10px)] truncate text-[clamp(14px,2vh,22px)] font-medium text-ink-muted">
            {facts.join(" · ")}
          </p>
        )}
        {text && (
          <p className="mt-[clamp(8px,1.4vh,16px)] line-clamp-3 text-[clamp(14px,2vh,22px)] leading-[1.5] text-ink-muted">
            {text}
          </p>
        )}
      </div>
    </div>
  );
}

function PersonCell({ person, onOpen }: { person: SearchPerson; onOpen: () => void }) {
  const width = bpBoxCss(BP_STUDIO_PERSON_BOX);
  return (
    <div className="shrink-0 text-center" style={{ width }}>
      <button
        {...bpsFocus({ onSelect: onOpen, restoreKey: `person:${person.id}` })}
        data-bp-tile
        aria-label={person.name}
        className="relative grid aspect-square w-full place-items-center overflow-hidden rounded-full bg-[var(--bp-panel-2)]"
      >
        {person.profile ? (
          <img
            src={bpCardArt(`${HEADSHOT}${person.profile}`, bpBoxPx(BP_STUDIO_PERSON_BOX))}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full rounded-full object-cover"
          />
        ) : (
          <User size={34} className="text-ink-muted" strokeWidth={1.7} />
        )}
      </button>
      <div className="mt-[clamp(9px,1.3vh,14px)] truncate text-[clamp(13.5px,1.95vh,21px)] font-medium leading-[1.35] text-ink">
        {person.name}
      </div>
      {person.knownFor && (
        <div className="truncate text-[clamp(12.5px,1.75vh,19px)] leading-[1.35] text-ink-muted">
          {person.knownFor}
        </div>
      )}
    </div>
  );
}

function MangaCell({ manga, onOpen }: { manga: MangaSummary; onOpen: () => void }) {
  return (
    <BpsPosterCard
      title={manga.title}
      subtitle={[manga.year, manga.author].filter(Boolean).join(" · ") || undefined}
      image={bpCardArt(manga.cover, bpBoxPx(BP_TILE_BOX.poster))}
      onSelect={onOpen}
      restoreKey={`manga:${manga.id}`}
    />
  );
}

/** A poster with its title under it. Plays the click the search cards always had. */
export function BpStudioTitleCell({ meta, onSelect }: { meta: Meta; onSelect: (m: Meta) => void }) {
  return (
    <BpTile
      meta={meta}
      caption
      onSelect={(m) => {
        SFX.click();
        onSelect(m);
      }}
    />
  );
}

function titleCell(m: Meta, h: BpCellHandlers): BpGroupCell {
  const open =
    m.type === "manga"
      ? () => openManga(m.id, { title: m.name, cover: m.poster }, h.onCommit)
      : h.onSelect;
  return { key: m.id, node: <BpStudioTitleCell meta={m} onSelect={open} /> };
}

/** The sections Studio draws its own way. Null means the shared cells are right already. */
export function bpStudioSearchCells(
  section: BpSearchSection,
  h: BpCellHandlers,
): BpGroupCell[] | null {
  switch (section.kind) {
    case "top":
      return section.meta
        ? [
            {
              key: section.meta.id,
              node: (
                <TopMatch meta={section.meta} overview={section.overview} onSelect={h.onSelect} />
              ),
            },
          ]
        : [];

    case "titles":
      return section.metas.map((m) => titleCell(m, h));

    case "anime":
      return section.anime.map((hit) => titleCell(animeMeta(hit), h));

    case "people":
      return section.people.map((p) => ({
        key: `person:${p.id}`,
        node: (
          <PersonCell
            person={p}
            onOpen={() => {
              h.onCommit();
              pushBigPicture({ kind: "person", personId: p.id, name: p.name });
            }}
          />
        ),
      }));

    case "manga":
      return section.manga.map((m) => ({
        key: `manga:${m.id}`,
        node: <MangaCell manga={m} onOpen={() => openManga(m.id, m, h.onCommit)} />,
      }));

    case "collections":
      return section.collections.map((hit) => ({
        key: `collection:${hit.id}`,
        node: (
          <BpsWideCard
            title={hit.name}
            image={hit.image ? bpCardArt(hit.image, bpBoxPx(BP_TILE_BOX.wide)) : undefined}
            restoreKey={`collection:${hit.id}`}
            onSelect={() => {
              h.onCommit();
              pushBigPicture({
                kind: "collection",
                collectionId: hit.id,
                name: hit.name,
                image: hit.image,
              });
            }}
          />
        ),
      }));

    default:
      return null;
  }
}
