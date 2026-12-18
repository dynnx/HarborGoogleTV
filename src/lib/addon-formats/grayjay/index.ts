import { CLASSES_SOURCE } from "./runtime-classes";
import { CORE_SOURCE } from "./runtime-core";
import { DOM_SOURCE } from "./runtime-dom";
import { PLATFORM_SOURCE } from "./runtime-platform";

export * from "./config";
export type * from "./answers";

export type GrayjayMeta = {
  /** The plugin's config file as it was downloaded. */
  config: Record<string, unknown>;
  settings?: Record<string, string | boolean | number>;
  /** What the last answer's `state` held. Plugins use it to skip work when they start again. */
  savedState?: string | null;
};

/** The plugin's script with everything it expects around it, as code that calls `harbor.register`. */
export function compose(source: string, meta: GrayjayMeta): string {
  return `(function () {
${PLATFORM_SOURCE}
${DOM_SOURCE}
${CLASSES_SOURCE}
${CORE_SOURCE}
harbor.register(createRuntime(harbor, ${JSON.stringify(source)}, ${JSON.stringify(meta)}));
})();`;
}
