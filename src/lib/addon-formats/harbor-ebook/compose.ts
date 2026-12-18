import { BARE_PRELUDE } from "../shared/base";

export type HarborEbookMeta = {
  id: string;
  name: string;
  /** What the person changed in the extension's settings; the rest keep their defaults. */
  settings?: Record<string, unknown>;
};

/** The whole script for one book extension: the runtime, then the extension's own code as data. It
 * leaves `plugin` defined, so it runs as it is in the Mac's worker and inside `runnable` in the
 * iPhone and Apple TV apps. */
export function composeHarborEbook(code: string, meta: HarborEbookMeta, runtime: string): string {
  const options = JSON.stringify({
    id: meta.id,
    name: meta.name,
    code,
    settings: meta.settings ?? {},
  });
  return `${BARE_PRELUDE}\n${runtime}\nvar plugin = HarborEbook.start(harbor, ${options});\n`;
}
