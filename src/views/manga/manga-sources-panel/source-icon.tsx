import { useState, type ComponentType } from "react";
import { CoverImg } from "@/components/cover-img";

export type SourceIconType = ComponentType<{ size?: number; className?: string }>;

export function SourceIcon({
  src,
  name,
  icon: Icon,
}: {
  src?: string;
  name?: string;
  icon?: SourceIconType;
}) {
  const [failed, setFailed] = useState(false);
  const initials =
    (name ?? "")
      .replace(/[^a-z0-9]/gi, "")
      .slice(0, 2)
      .toUpperCase() || "?";
  return (
    <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-canvas ring-1 ring-edge-soft">
      {src && !failed ? (
        <CoverImg
          src={src}
          alt=""
          className="h-7 w-7 object-contain"
          onError={() => setFailed(true)}
        />
      ) : Icon ? (
        <Icon size={20} className="text-ink-muted" />
      ) : (
        <span className="text-[13px] font-bold text-ink-muted">{initials}</span>
      )}
    </span>
  );
}
