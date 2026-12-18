import { compose, type SiteAnswer, type SiteProblem } from "@/lib/addon-formats/grayjay";
import { PluginWorker } from "@/lib/manga/plugins/worker-host";
import { siteHttp, type SiteFetch } from "./http";

export type SiteToRun = {
  id: string;
  name: string;
  config: Record<string, unknown>;
  allowUrls: string[];
  script: string;
  settings: Record<string, string>;
  savedState: string | null;
};

export class SiteError extends Error {
  readonly type: string;
  readonly url?: string;
  constructor(problem: SiteProblem) {
    super(problem.message);
    this.name = "SiteError";
    this.type = problem.type;
    this.url = problem.url;
  }
}

/** Evaluating a large plugin takes a moment on its own, before any page is fetched. */
const READY_TIMEOUT_MS = 15_000;
/** A call may need dozens of pages one after another. A loop that never ends is stopped here too. */
export const CALL_TIMEOUT_MS = 60_000;

/** One plugin in its own worker. Nothing in here touches the app, so tests run the same code. */
export class SiteRunner {
  private worker: PluginWorker;
  private onState: (state: string) => void;

  constructor(
    site: SiteToRun,
    fetchOnce: SiteFetch,
    hooks: { onState?: (state: string) => void; onLog?: (line: string) => void } = {},
  ) {
    this.onState = hooks.onState ?? (() => {});
    this.worker = new PluginWorker(
      {
        id: site.id,
        name: site.name,
        version: "",
        lang: "",
        nsfw: false,
        repoUrl: "",
        source: "",
        hash: "",
        enabled: true,
        hasTags: false,
      },
      {
        readyTimeoutMs: READY_TIMEOUT_MS,
        source: async () =>
          compose(site.script, {
            config: site.config,
            settings: site.settings,
            savedState: site.savedState,
          }),
        http: siteHttp(site.allowUrls, fetchOnce),
        onLog: (_level, args) => hooks.onLog?.(args.map(String).join(" ").slice(0, 500)),
      },
    );
  }

  async call<T>(
    method: string,
    request: Record<string, unknown> = {},
    options: { signal?: AbortSignal; timeoutMs?: number } = {},
  ): Promise<T> {
    let answer: SiteAnswer<T>;
    try {
      answer = (await this.worker.call(
        method,
        [request],
        options.timeoutMs ?? CALL_TIMEOUT_MS,
        options.signal,
      )) as SiteAnswer<T>;
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") throw error;
      const message = error instanceof Error ? error.message : String(error);
      throw new SiteError({
        type: /timed out|did not start in time/.test(message) ? "TooSlow" : "Crashed",
        message,
      });
    }
    if (!answer || typeof answer !== "object")
      throw new SiteError({ type: "Crashed", message: "no answer" });
    if (!answer.ok) throw new SiteError(answer.error);
    if (typeof answer.state === "string") this.onState(answer.state);
    return answer.value;
  }

  busy(): boolean {
    return this.worker.pendingCalls() > 0;
  }

  dispose(): void {
    this.worker.dispose();
  }
}
