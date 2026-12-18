// These two come with packages Harbor already uses (cheerio and the PDF reader), so they have no
// entry of their own in package.json. scripts/build-reader-runtimes.mjs knows where to find them.
declare module "htmlparser2" {
  export const Parser: new (...args: unknown[]) => unknown;
}
declare module "@noble/ciphers/aes.js" {
  export const gcm: (...args: unknown[]) => unknown;
}
