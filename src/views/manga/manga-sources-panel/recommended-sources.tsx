import { Loader2, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import { RECOMMENDED_EXTENSIONS } from "@/lib/manga/seanime/recommended";
import { addMangaDexSource, listMangaSources, subscribeMangaSources } from "@/lib/manga/sources";
import { MANGADEX_ICON, MANGADEX_ID, MANGADEX_NAME } from "@/lib/manga/sources/mangadex";
import { CARD } from "./shared";
import { SourceIcon } from "./source-icon";
import { installExtension, seanimeInstaller, seanimeReason } from "./use-seanime";

type Offer = { id: string; name: string; pitch: string; icon?: string; add: () => Promise<void> };

const OFFERS: Offer[] = [
  {
    id: MANGADEX_ID,
    name: MANGADEX_NAME,
    pitch: "Free and run by volunteers. Chapters come from the groups that translate them.",
    icon: MANGADEX_ICON,
    add: async () => {
      if (!addMangaDexSource()) throw new Error("Could not add that source.");
    },
  },
  ...RECOMMENDED_EXTENSIONS.map(({ id, name, pitch, url }) => ({
    id,
    name,
    pitch,
    add: async () => {
      const [manifest] = await (await seanimeInstaller()).lookUpSeanime(url);
      if (!manifest) throw new Error("That extension isn't available right now.");
      await installExtension(manifest);
    },
  })),
];

/** Sources that can be added in one click. Nothing is added until the click. */
export function RecommendedSources() {
  const t = useT();
  const [, redraw] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ id: string; reason: string } | null>(null);
  useEffect(() => subscribeMangaSources(() => redraw((n) => n + 1)), []);

  const held = new Set(listMangaSources().map((s) => s.id));
  const offered = OFFERS.filter((offer) => !held.has(offer.id));
  if (offered.length === 0) return null;

  const add = async (offer: Offer) => {
    if (busy) return;
    setBusy(offer.id);
    setFailed(null);
    try {
      await offer.add();
    } catch (error) {
      setFailed({ id: offer.id, reason: seanimeReason(error) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="flex flex-col gap-3">
      <h2 className="mt-2 px-1 text-[12.5px] font-bold uppercase tracking-[0.12em] text-ink-subtle">
        {t("Recommended")}
      </h2>
      <div className={`divide-y divide-edge-soft ${CARD}`}>
        {offered.map((offer) => (
          <div key={offer.id} className="flex items-center gap-4 px-5 py-4">
            <SourceIcon src={offer.icon} name={offer.name} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate text-[16px] font-semibold text-ink">{offer.name}</span>
              {failed?.id === offer.id ? (
                <span role="alert" className="text-[13px] text-danger">
                  {t(failed.reason)}
                </span>
              ) : (
                <span className="text-[13px] leading-snug text-ink-muted">{t(offer.pitch)}</span>
              )}
            </div>
            <button
              type="button"
              onClick={() => void add(offer)}
              disabled={busy !== null}
              aria-label={t("Add {name}", { name: offer.name })}
              className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-raised px-4 text-[14px] font-semibold text-ink ring-1 ring-edge-soft transition-all hover:ring-edge active:scale-[0.97] disabled:opacity-60 motion-reduce:active:scale-100"
            >
              {busy === offer.id ? (
                <Loader2 size={16} className="animate-spin motion-reduce:animate-none" />
              ) : (
                <Plus size={16} strokeWidth={2.4} />
              )}
              {t("Add")}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
