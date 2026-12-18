import { CoverImg } from "@/components/cover-img";

/** An audiobook has no picture of its own, so its cover fills the stage behind the controls. */
export function AudiobookCover({ cover, name }: { cover: string; name: string }) {
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center">
      <CoverImg
        src={cover}
        alt={name}
        draggable={false}
        className="max-h-[46vh] max-w-[46vw] rounded-2xl object-contain shadow-[0_24px_80px_-20px_rgba(0,0,0,0.8)]"
      />
    </div>
  );
}
