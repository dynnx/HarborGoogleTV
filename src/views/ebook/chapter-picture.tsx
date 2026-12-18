import { useProxiedImageSrc } from "@/lib/remote-image-proxy";

export function ChapterPicture({
  src,
  headers,
}: {
  src: string;
  headers?: Record<string, string>;
}) {
  return (
    <img
      src={useProxiedImageSrc(src, { originalSize: true, headers })}
      className="mx-auto my-10 max-h-[80vh] max-w-full rounded"
      alt=""
    />
  );
}
