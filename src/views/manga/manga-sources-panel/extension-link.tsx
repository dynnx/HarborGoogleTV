import { Check, Link2, Loader2, Plus } from "lucide-react";
import { useState } from "react";
import { useT } from "@/lib/i18n";
import { installedPluginsSync } from "@/lib/manga/plugins";
import { addVideoExtensions, type VideoExtensions } from "@/lib/plugins/seanime-link";
import { confirmStranger } from "@/lib/plugins/trust";
import { pluginErrorCode } from "@/lib/streams/plugins/types";
import { SEANIME_PREFIX, type SeanimeManifest } from "@/lib/manga/seanime/manifest";
import { CARD, INPUT } from "./shared";
import { SourceIcon } from "./source-icon";
import { installExtension, seanimeInstaller, seanimeReason } from "./use-seanime";

/** Adds an extension from a link to its manifest, or from a list of them. */
export function ExtensionLink() {
  const t = useT();
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [found, setFound] = useState<SeanimeManifest[]>([]);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const held = new Set(installedPluginsSync().map((p) => p.id));

  const run = async (key: string, work: () => Promise<string | null>) => {
    if (busy) return;
    setBusy(key);
    setNote(null);
    try {
      const text = await work();
      if (text) setNote({ text, bad: false });
    } catch (error) {
      setNote({ text: t(seanimeReason(error)), bad: true });
    } finally {
      setBusy(null);
    }
  };

  const install = async (manifest: SeanimeManifest) => {
    await installExtension(manifest);
    return t("{name} is ready.", { name: manifest.name });
  };

  const look = () =>
    run("link", async () => {
      const address = link.trim();
      if (!/^https?:\/\/.+/i.test(address))
        throw new Error("Type the whole link, starting with https://");
      if (!(await confirmStranger(t, [address]))) return null;
      const [manga, video] = await Promise.allSettled([
        (await seanimeInstaller()).lookUpSeanime(address),
        addVideoExtensions(address),
      ]);
      const watching = video.status === "fulfilled" ? videoNote(video.value) : null;
      if (manga.status === "rejected") {
        // The other look says why in better words when the extension is one Harbor can't run.
        if (video.status === "rejected" && pluginErrorCode(video.reason) === "not-supported")
          throw video.reason;
        if (!watching) throw manga.reason;
        setLink("");
        setFound([]);
        return watching;
      }
      const list = manga.value;
      if (list.length > 1) {
        setFound(list);
        const pick = t("{n} extensions at that link. Pick the ones you want.", { n: list.length });
        return watching ? `${pick} ${watching}` : pick;
      }
      const ready = await install(list[0]);
      setLink("");
      setFound([]);
      return watching ? `${ready} ${watching}` : ready;
    });

  const videoNote = (video: VideoExtensions | null): string | null => {
    if (!video) return null;
    if (video.ready)
      return t("{name} is for watching. It is ready, in Settings under Plugins.", {
        name: video.ready,
      });
    return t("{n} more for watching are in Settings, under Plugins.", { n: video.count });
  };

  return (
    <div className={`flex flex-col gap-2.5 px-5 py-4 ${CARD}`}>
      <div className="flex items-center gap-2 text-ink-muted">
        <Link2 size={16} />
        <span className="text-[13.5px] font-semibold text-ink">
          {t("Add an extension by link")}
        </span>
      </div>
      <p className="text-[13px] leading-relaxed text-ink-subtle">
        {t("Works with manga extensions made for Seanime. Harbor runs them apart from your files.")}
      </p>
      <div className="flex gap-2.5">
        <input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void look();
          }}
          aria-label={t("Add an extension by link")}
          placeholder="https://example.com/manifest.json"
          inputMode="url"
          autoCapitalize="off"
          spellCheck={false}
          className={`${INPUT} min-w-0 flex-1`}
        />
        <button
          type="button"
          onClick={() => void look()}
          disabled={busy !== null || !link.trim()}
          className="flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-accent px-5 text-[14.5px] font-semibold text-canvas transition-all hover:opacity-90 active:scale-[0.98] disabled:opacity-60"
        >
          {busy === "link" ? (
            <Loader2 size={17} className="animate-spin motion-reduce:animate-none" />
          ) : (
            <Plus size={17} strokeWidth={2.4} />
          )}
          {t("Add")}
        </button>
      </div>
      {note && (
        <p
          role="status"
          className={`text-[13px] font-medium ${note.bad ? "text-danger" : "text-ink-muted"}`}
        >
          {note.text}
        </p>
      )}
      {found.length > 0 && (
        <div className="-mx-5 -mb-4 mt-1 max-h-[min(50vh,520px)] divide-y divide-edge-soft overflow-y-auto overscroll-contain border-t border-edge-soft">
          {found.map((manifest) => {
            const added = held.has(SEANIME_PREFIX + manifest.id.toLowerCase());
            return (
              <div key={manifest.id} className="flex items-center gap-4 px-5 py-3.5">
                <SourceIcon src={manifest.icon} name={manifest.name} />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-[15px] font-semibold text-ink">
                    {manifest.name}
                  </span>
                  <span className="line-clamp-2 text-[12.5px] leading-snug text-ink-subtle">
                    {manifest.description ?? t("Version {version}", { version: manifest.version })}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={added || busy !== null}
                  onClick={() => void run(manifest.id, () => install(manifest))}
                  aria-label={t("Add {name}", { name: manifest.name })}
                  className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-raised px-3 text-[13px] font-semibold text-ink ring-1 ring-edge-soft transition-all hover:ring-edge active:scale-95 disabled:opacity-60 motion-reduce:active:scale-100"
                >
                  {busy === manifest.id ? (
                    <Loader2 size={14} className="animate-spin motion-reduce:animate-none" />
                  ) : added ? (
                    <Check size={14} strokeWidth={2.4} />
                  ) : (
                    <Plus size={14} strokeWidth={2.4} />
                  )}
                  {added ? t("Added") : t("Add")}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
