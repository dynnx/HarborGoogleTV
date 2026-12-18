import { stripTypes } from "./compose";

/** An extension's TypeScript as plain JavaScript. The extension's code is only read here, not run. */
export async function readTypeScript(code: string): Promise<string> {
  const { default: compiler } = await import("@/assets/manga-extensions/typescript.js?raw");
  return stripTypes(compiler, code);
}
