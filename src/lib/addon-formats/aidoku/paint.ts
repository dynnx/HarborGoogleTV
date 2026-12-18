import type { PaintPlan } from "./runtime/engine";
import { fromBase64 } from "./runtime/bytes";

// The page's half of a source's image work: the sandbox wrote down which rectangle goes where,
// and this copies them. It runs where there is a canvas, never in the sandbox.

const MAX_SIDE = 16_384;
const MAX_AREA = 64 * 1024 * 1024;

type Surface = { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D };

function surface(width: number, height: number): Surface {
  if (
    !(width >= 1 && height >= 1) ||
    width > MAX_SIDE ||
    height > MAX_SIDE ||
    width * height > MAX_AREA
  )
    throw new Error("The page image has a size Harbor can't draw");
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The page image couldn't be drawn");
  return { canvas, context };
}

const decode = (bytes: Uint8Array) => createImageBitmap(new Blob([bytes.slice()]));

/** The finished page as image bytes. */
export async function paintPage(page: Uint8Array, plan: PaintPlan): Promise<Uint8Array> {
  const shown = plan.pictures[plan.show];
  if (!shown) throw new Error("The page image couldn't be drawn");
  if ("data" in shown) return fromBase64(shown.data);
  if ("page" in shown) return page;
  const ready = new Map<number, ImageBitmap | HTMLCanvasElement>();
  const open: ImageBitmap[] = [];
  const picture = async (
    index: number,
    depth: number,
  ): Promise<ImageBitmap | HTMLCanvasElement> => {
    const known = ready.get(index);
    if (known) return known;
    const item = plan.pictures[index];
    if (!item || depth > 8) throw new Error("The page image couldn't be drawn");
    if (!("steps" in item)) {
      const bitmap = await decode("page" in item ? page : fromBase64(item.data));
      open.push(bitmap);
      ready.set(index, bitmap);
      return bitmap;
    }
    const { canvas, context } = surface(item.width, item.height);
    for (const step of item.steps) {
      const from = await picture(step.picture, depth + 1);
      const [sx, sy, sw, sh] = step.from as [number, number, number, number];
      const [dx, dy, dw, dh] = step.to as [number, number, number, number];
      if (!(sw > 0 && sh > 0)) continue;
      context.save();
      if (step.turn) {
        const [tx, ty, scaleX, scaleY, angle] = step.turn as [
          number,
          number,
          number,
          number,
          number,
        ];
        context.rotate(angle);
        context.scale(scaleX, scaleY);
        context.translate(tx, ty);
      }
      context.drawImage(from, sx, sy, sw, sh, dx, dy, dw, dh);
      context.restore();
    }
    ready.set(index, canvas);
    return canvas;
  };
  try {
    const canvas = (await picture(plan.show, 0)) as HTMLCanvasElement;
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.95));
    if (!blob) throw new Error("The page image couldn't be drawn");
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    for (const bitmap of open) bitmap.close();
  }
}
