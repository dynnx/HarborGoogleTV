// What scripts/build-addon-formats.mjs packs into aidoku-host.js for the iPhone and Apple TV apps.
// README.md beside this file describes it; everything goes in and comes out as text.
import runtime from "@/assets/addon-formats/aidoku-runtime.js?raw";
import { runnable } from "../shared/runnable";
import { openAix } from "./archive";
import { composeAidoku } from "./compose";
import { parseAidokuListing } from "./listing";
import type { AidokuPackage } from "./package";
import { fromBase64 } from "./runtime/bytes";
import { aidokuFields } from "./settings";

/** The sources in a downloaded list, as JSON, or "[]" when the text isn't such a list. */
export function parseListing(text: string, url: string): string {
  let json: unknown;
  try {
    json = JSON.parse(text.replace(/^﻿/, ""));
  } catch {
    return "[]";
  }
  return JSON.stringify(parseAidokuListing(json, url));
}

/** Opens a downloaded .aix given as base64: JSON `{ source, problem }`. Throws when it is damaged. */
export const open = (aix: string): string => JSON.stringify(openAix(fromBase64(aix)));

/** The settings to show for a source, as JSON. */
export const fields = (sourceJSON: string): string =>
  JSON.stringify(aidokuFields(JSON.parse(sourceJSON) as AidokuPackage));

/** A whole script that needs two globals, `harbor` and `WebAssembly`. */
export function compose(sourceJSON: string, metaJSON: string): string {
  const meta = JSON.parse(metaJSON || "{}") as Record<string, unknown>;
  return runnable(
    composeAidoku(
      JSON.parse(sourceJSON) as AidokuPackage,
      {
        id: String(meta.id ?? ""),
        name: String(meta.name ?? ""),
        settings: (meta.settings as Record<string, unknown> | undefined) ?? {},
      },
      runtime,
    ),
  );
}
