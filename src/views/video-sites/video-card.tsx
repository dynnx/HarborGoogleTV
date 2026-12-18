import { ListVideo, SquareArrowOutUpRight, UserRound } from "lucide-react";
import type { SiteItem, SitePicture } from "@/lib/addon-formats/grayjay";
import { useT, useUiLanguage } from "@/lib/i18n";
import { openUrl } from "@/lib/window";
import { clock, shortNumber, sinceText, viewsText } from "./copy";
import type { SitePageRef } from "./pages";

/** The smallest picture that still fills the space. Sites without sizes get their first one. */
export function pictureFor(pictures: SitePicture[], height: number): string {
  const usable = pictures.filter((p) => /^https?:\/\//i.test(p.url));
  const bySize = [...usable].sort((a, b) => a.quality - b.quality);
  return (bySize.find((p) => p.quality >= height) ?? (bySize.at(-1)?.quality ? bySize.at(-1) : usable[0]))
    ?.url ?? "";
}

export function PersonIcon({ url, size }: { url: string; size: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center overflow-hidden rounded-full bg-elevated text-ink-subtle"
      style={{ width: size, height: size }}
    >
      {/^https?:\/\//i.test(url) ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          draggable={false}
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
        />
      ) : (
        <UserRound size={size * 0.5} />
      )}
    </span>
  );
}

export function SiteCard({
  item,
  onOpen,
}: {
  item: SiteItem;
  onOpen: (page: SitePageRef) => void;
}) {
  const t = useT();
  const lang = useUiLanguage();
  if (item.type === "channel") {
    return (
      <button
        type="button"
        onClick={() => onOpen({ kind: "channel", url: item.url, name: item.name })}
        className="group flex items-center gap-4 rounded-xl p-2 text-start transition-colors hover:bg-elevated/40"
      >
        <PersonIcon url={item.icon} size={72} />
        <span className="flex min-w-0 flex-col gap-1">
          <strong className="line-clamp-2 text-[14.5px] font-semibold text-ink">{item.name}</strong>
          {item.subscribers !== null && (
            <small className="text-[12.5px] text-ink-subtle">
              {t("{count} followers", { count: shortNumber(item.subscribers, lang) })}
            </small>
          )}
        </span>
      </button>
    );
  }
  const picture = pictureFor(item.pictures, 480);
  const opensHere = item.type === "video" || item.type === "playlist";
  const facts = [
    item.author?.name,
    item.views !== null && item.views > 0
      ? viewsText(t, item.views, lang)
      : "",
    item.date !== null ? sinceText(item.date, lang) : "",
  ].filter(Boolean);
  return (
    <button
      type="button"
      onClick={() => {
        if (item.type === "video") onOpen({ kind: "video", url: item.url, name: item.name });
        else if (item.type === "playlist")
          onOpen({ kind: "playlist", url: item.url, name: item.name });
        else openUrl(item.shareUrl || item.url);
      }}
      className="group flex min-w-0 flex-col gap-2.5 text-start"
    >
      <span className="relative block aspect-video w-full overflow-hidden rounded-xl bg-elevated/50 ring-1 ring-edge-soft">
        {picture && (
          <img
            src={picture}
            alt=""
            loading="lazy"
            draggable={false}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        )}
        {item.live ? (
          <b className="absolute bottom-2 start-2 rounded-md bg-danger px-1.5 py-0.5 text-[11px] font-bold text-white">
            {t("Live")}
          </b>
        ) : item.type === "playlist" ? (
          <b className="absolute bottom-2 end-2 flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 text-[11.5px] font-semibold text-white">
            <ListVideo size={13} />
            {item.count !== null && item.count > 0 ? item.count : t("Playlist")}
          </b>
        ) : (
          item.duration !== null &&
          item.duration > 0 && (
            <b className="absolute bottom-2 end-2 rounded-md bg-black/75 px-1.5 py-0.5 text-[11.5px] font-semibold tabular-nums text-white">
              {clock(item.duration)}
            </b>
          )
        )}
        {!opensHere && (
          <b className="absolute end-2 top-2 flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 text-[11.5px] font-semibold text-white">
            <SquareArrowOutUpRight size={12} />
            {t("Opens in your browser")}
          </b>
        )}
      </span>
      <span className="flex min-w-0 flex-col gap-1">
        <strong className="line-clamp-2 text-[14px] font-semibold leading-[19px] text-ink">
          {item.name}
        </strong>
        <small className="line-clamp-2 text-[12.5px] leading-[17px] text-ink-subtle">
          {facts.join(" · ")}
        </small>
      </span>
    </button>
  );
}
