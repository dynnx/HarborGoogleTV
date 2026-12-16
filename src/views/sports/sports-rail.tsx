import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useT } from "@/lib/i18n";
import { useDragScroll } from "@/lib/use-drag-scroll";

/** The Sports home row: heading, arrows and a draggable rail, for cards other than fixtures. */
export function SportsRail({
  title,
  description,
  count,
  action,
  children,
}: {
  title: string;
  description?: string;
  count?: number;
  action?: ReactNode;
  children: ReactNode;
}) {
  const t = useT();
  const { ref: rail, handlers } = useDragScroll<HTMLDivElement>();
  const scroll = (direction: number) =>
    rail.current?.scrollBy({
      left: direction * rail.current.clientWidth * 0.8,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  return (
    <section className="sh-section">
      <div className="sh-section-head">
        <div>
          <h2>
            {title}
            {count !== undefined && <span>{count}</span>}
          </h2>
          {description && <p>{description}</p>}
        </div>
        <div className="sh-row-arrows">
          {action}
          <button className="sh-icon" aria-label={t("Scroll left")} onClick={() => scroll(-1)}>
            <ChevronLeft size={20} />
          </button>
          <button className="sh-icon" aria-label={t("Scroll right")} onClick={() => scroll(1)}>
            <ChevronRight size={20} />
          </button>
        </div>
      </div>
      <div
        className="sh-event-rail"
        ref={rail}
        role="region"
        aria-label={title}
        tabIndex={0}
        {...handlers}
      >
        {children}
      </div>
    </section>
  );
}
