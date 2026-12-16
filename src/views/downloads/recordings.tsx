import { FolderOpen, Play, Trash2 } from "lucide-react";
import { useState } from "react";
import { formatBytes } from "@/components/player/dvr-modal/utils";
import {
  forgetRecordings,
  useFinishedRecordings,
  type FinishedRecording,
} from "@/lib/dvr/finished";
import { useDvr } from "@/lib/dvr/provider";
import { useT, useUiLanguage } from "@/lib/i18n";
import { useView } from "@/lib/view";

/** Live TV recordings that are done. Hidden until there is one. */
export function Recordings() {
  const t = useT();
  const locale = useUiLanguage();
  const list = useFinishedRecordings();
  const { reveal, trash } = useDvr();
  const { openPlayer } = useView();
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState("");
  if (list.length === 0) return null;

  const play = (one: FinishedRecording) =>
    openPlayer({
      meta: { id: `recording:${one.path}`, type: "movie", name: one.title },
      url: one.path,
      title: one.title,
      subtitle: one.channel,
      notWebReady: true,
      streamRef: { resolvedFilename: one.path.split(/[\\/]/).pop() },
    });
  const remove = async (paths: string[]) => {
    setProblem("");
    const gone: string[] = [];
    for (const path of paths) {
      try {
        await trash(path);
        gone.push(path);
      } catch {
        setProblem(t("Some recordings could not be moved to the Trash."));
      }
    }
    forgetRecordings(gone);
    setAsking(false);
  };
  const icon =
    "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-raised hover:text-ink";
  return (
    <section className="mb-8">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-[17px] font-semibold text-ink">{t("Recordings")}</h2>
        <div className="flex items-center gap-3 text-[12.5px] font-medium">
          {asking && (
            <button type="button" onClick={() => setAsking(false)} className="text-ink-muted">
              {t("Cancel")}
            </button>
          )}
          <button
            type="button"
            onClick={() => (asking ? void remove(list.map((one) => one.path)) : setAsking(true))}
            className={asking ? "text-danger" : "text-ink-subtle hover:text-ink"}
          >
            {asking ? t("Move {n} to the Trash", { n: list.length }) : t("Delete all")}
          </button>
        </div>
      </div>
      {problem && <p className="mb-2 text-[13px] text-danger">{problem}</p>}
      <ul className="flex flex-col gap-1.5">
        {list.map((one) => (
          <li
            key={one.path}
            className="flex items-center gap-2 rounded-xl border border-edge-soft bg-elevated/40 px-3 py-2.5"
          >
            <button type="button" aria-label={t("Play")} onClick={() => play(one)} className={icon}>
              <Play size={17} fill="currentColor" />
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14.5px] font-medium text-ink">{one.title}</p>
              <p className="truncate text-[12.5px] tabular-nums text-ink-subtle">
                {[
                  one.channel !== one.title && one.channel,
                  new Date(one.startedAtMs).toLocaleString(locale, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }),
                  t("{n} min", { n: Math.max(1, Math.round(one.seconds / 60)) }),
                  formatBytes(one.bytes),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <button
              type="button"
              aria-label={t("Show in folder")}
              title={t("Show in folder")}
              onClick={() => void reveal(one.path)}
              className={icon}
            >
              <FolderOpen size={16} />
            </button>
            <button
              type="button"
              aria-label={t("Move to the Trash")}
              title={t("Move to the Trash")}
              onClick={() => void remove([one.path])}
              className={icon}
            >
              <Trash2 size={16} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
