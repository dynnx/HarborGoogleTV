import { BARE_PRELUDE } from "../shared/base";
import type { AidokuPackage } from "./package";
import { aidokuSettings } from "./settings";

export type AidokuMeta = { id: string; name: string; settings?: Record<string, unknown> };

/** The whole script for one source: the runtime, then the module and what it starts with. */
export function composeAidoku(source: AidokuPackage, meta: AidokuMeta, runtime: string): string {
  const options = {
    id: meta.id,
    name: meta.name,
    wasm: source.wasm,
    languages: source.info.languages,
    listings: source.listings,
    filters: source.filters,
    atOnce: Number(source.config.maximumParallelRequests) || undefined,
    settings: aidokuSettings(source, meta.settings),
  };
  const data = JSON.stringify(options);
  return `${BARE_PRELUDE}\n${runtime}\nvar plugin = HarborAidoku.start(harbor, ${data});\n`;
}
