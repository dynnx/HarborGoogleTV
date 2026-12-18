import { BARE_PRELUDE } from "../shared/base";

export type LnreaderMeta = {
  id: string;
  name: string;
  site?: string;
  settings?: Record<string, unknown>;
};

/** The whole script for one plugin: the runtime, then the plugin's own code as data. */
export function composeLnreader(code: string, meta: LnreaderMeta, runtime: string): string {
  const options = JSON.stringify({
    id: meta.id,
    name: meta.name,
    site: meta.site ?? "",
    code,
    settings: meta.settings ?? {},
  });
  return `${BARE_PRELUDE}\n${runtime}\nvar plugin = HarborLnreader.start(harbor, ${options});\n`;
}
