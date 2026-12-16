import { memo, useState, type CSSProperties } from "react";
import type { PageSize } from "@/lib/manga/tv-reader";
import { useBpT } from "../bp-i18n";
import { dropPage, usePageImage } from "./use-bp-manga-pages";

export const BpMangaPage = memo(function BpMangaPage({
  url,
  index,
  attempt,
  onSize,
  className = "",
  style,
}: {
  url: string;
  index: number;
  attempt: number;
  onSize: (index: number, size: PageSize) => void;
  className?: string;
  style?: CSSProperties;
}) {
  const t = useBpT();
  const { src, failed } = usePageImage(url, attempt);
  const [broken, setBroken] = useState<string | null>(null);
  if (failed || (src && broken === `${attempt}:${src}`)) {
    return (
      <p
        dir="auto"
        className="grid h-full w-full place-items-center p-8 text-center text-[clamp(14px,2vh,24px)] opacity-70"
      >
        {t("Page {n} didn't load. Press OK, then Try again.", { n: index + 1 })}
      </p>
    );
  }
  if (!src) {
    return (
      <span className="grid h-full w-full place-items-center">
        <span className="block h-9 w-9 rounded-full border-2 border-current border-t-transparent opacity-60 [animation:bp-intro-spin_1100ms_linear_infinite] motion-reduce:[animation:none]" />
      </span>
    );
  }
  return (
    <img
      src={src}
      alt={t("Page {n}", { n: index + 1 })}
      decoding="async"
      referrerPolicy="no-referrer"
      draggable={false}
      onLoad={(e) =>
        onSize(index, { w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })
      }
      onError={() => {
        dropPage(url);
        setBroken(`${attempt}:${src}`);
      }}
      className={className}
      style={style}
    />
  );
});
