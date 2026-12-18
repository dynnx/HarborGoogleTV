// Packed by scripts/build-reader-runtimes.mjs into src/assets/addon-formats/aidoku-runtime.js.
import { AidokuEngine, type EngineOptions, type Harbor } from "./engine";

export function start(harbor: Harbor, source: EngineOptions): Record<string, unknown> {
  const engine = new AidokuEngine(harbor, source);
  const provider = {
    id: source.id,
    name: source.name,
    popular: (offset?: number, tag?: string) => engine.popular(offset, tag),
    search: (query: string, offset?: number, tag?: string) => engine.search(query, offset, tag),
    detail: (id: string) => engine.detail(id),
    chapters: (id: string) => engine.chapterList(id),
    pageUrls: (chapterId: string) => engine.pages(chapterId),
    pageImage: (
      url: string,
      headers: Record<string, string>,
      context: Record<string, string> | null,
      data: string,
    ) => engine.pageImage(url, headers, context, data),
    tags: () => engine.tags(),
    check: () => engine.check(),
  };
  harbor.register(provider);
  return provider;
}
