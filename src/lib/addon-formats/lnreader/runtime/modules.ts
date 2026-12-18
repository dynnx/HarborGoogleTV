import { gcm } from "@noble/ciphers/aes.js";
import * as cheerio from "cheerio";
import { Parser } from "htmlparser2";
import { dayjs } from "./dates";
import type { Init, Response, Web } from "./web";

// What `require` gives a plugin. The names and answers follow LNReader's plugin documentation.

const NOVEL_STATUS = {
  Unknown: "Unknown",
  Ongoing: "Ongoing",
  Completed: "Completed",
  Licensed: "Licensed",
  PublishingFinished: "Publishing Finished",
  Cancelled: "Cancelled",
  OnHiatus: "On Hiatus",
  STUB: "STUB",
  Inactive: "Inactive",
};

const FILTER_TYPES = {
  TextInput: "Text",
  Picker: "Picker",
  CheckboxGroup: "Checkbox",
  Switch: "Switch",
  ExcludableCheckboxGroup: "XCheckbox",
  MultiText: "MultiText",
};

const ERROR_TEXT = {
  Captcha: "The website wants to check that you are a person, so Harbor can't read it",
  Cloudflare: "The website blocks apps like Harbor",
  RateLimited: "The website is asking for a pause. Try again later",
  NotFound: "That page was not found",
  NovelNotFound: "That novel was not found",
  ChapterNotFound: "That chapter was not found",
  AuthRequired: "The website wants you to sign in",
  EmptyContent: "The page had no text to read",
  InvalidResponse: "The website sent something the source could not read",
  NetworkError: "The website could not be reached",
};
type ErrorCode = keyof typeof ERROR_TEXT;
const ERROR_CODES = Object.fromEntries(Object.keys(ERROR_TEXT).map((k) => [k, k])) as Record<
  ErrorCode,
  ErrorCode
>;

type Details = { status?: number; message?: string; url?: string };

function createPluginError(code: ErrorCode, details: Details = {}) {
  const error = new Error(ERROR_TEXT[code] ?? details.message ?? String(code));
  return Object.assign(error, {
    name: "PluginError",
    code,
    status: details.status,
    url: details.url,
  });
}

function httpError(status: number, details: Details = {}) {
  const code: ErrorCode =
    status === 401
      ? "AuthRequired"
      : status === 403 || status === 503
        ? "Cloudflare"
        : status === 404
          ? "NotFound"
          : status === 429
            ? "RateLimited"
            : "NetworkError";
  const error = createPluginError(code, { ...details, status });
  if (code === "NetworkError" && status)
    error.message = `The website answered with error ${status}`;
  return error;
}

function checkResponse(
  response: Response,
  options: { notFoundCode?: ErrorCode; search?: boolean } = {},
): Response {
  if (response.ok || (options.search && response.status === 404)) return response;
  if (response.status === 404 && options.notFoundCode)
    throw createPluginError(options.notFoundCode, { status: 404, url: response.url });
  throw httpError(response.status, { url: response.url });
}

const isChallengeHtml = (html: unknown): boolean =>
  /<title>\s*(just a moment|bot verification|attention required)|cf-challenge|challenge-platform\/h\//i.test(
    String(html ?? "").slice(0, 60_000),
  );

const hostOf = (url?: string) =>
  /^https?:\/\/(?:www\.)?([^/:?#]+)/i.exec(url ?? "")?.[1]?.toLowerCase();

function assertNoChallenge(html: unknown, asked?: string, got?: string): void {
  if (/^https?:\/\/(play\.google|apps\.apple|itunes\.apple)\.com/i.test(got ?? ""))
    throw createPluginError("InvalidResponse", { url: got });
  const from = hostOf(asked);
  const to = hostOf(got);
  const site = (host: string) => host.split(".").slice(-2).join(".");
  if (isChallengeHtml(html) || (from && to && site(from) !== site(to)))
    throw createPluginError("Captcha", { status: 403, url: got ?? asked });
}

type Held = { created: Date; value: unknown; expires?: number };

/** The plugin's own small store. Starts with the person's settings and lasts while it runs. */
function storageModule(settings: Record<string, unknown>) {
  const held = new Map<string, Held>(
    Object.entries(settings).map(([key, value]) => [key, { created: new Date(), value }]),
  );
  const storage = {
    set(key: string, value: unknown, expires?: Date | number) {
      held.set(key, {
        created: new Date(),
        value,
        expires: expires === undefined ? undefined : Number(expires),
      });
    },
    get(key: string, raw?: boolean) {
      const item = held.get(key);
      if (item?.expires && item.expires < Date.now()) {
        held.delete(key);
        return undefined;
      }
      return raw ? item : item?.value;
    },
    delete: (key: string) => void held.delete(key),
    clearAll: () => held.clear(),
    getAllKeys: () => [...held.keys()],
  };
  // These mirror what a page stored in LNReader's built-in browser. Harbor has no such page.
  const page = { get: () => undefined };
  return { storage, localStorage: page, sessionStorage: page };
}

const asBytes = (text: string) => new TextEncoder().encode(text);
const asTextOf = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

export function makeRequire(web: Web, settings: Record<string, unknown>) {
  const fetchText = async (url: string, init?: Init, encoding?: string): Promise<string> => {
    try {
      const response = await web.fetch(url, init);
      return response.ok ? response.read(encoding) : "";
    } catch {
      return "";
    }
  };
  const fetchProto = () => Promise.reject(new Error("Harbor can't read this kind of answer"));
  const modules: Record<string, unknown> = {
    cheerio,
    htmlparser2: { Parser },
    dayjs: Object.assign(dayjs, { default: dayjs, __esModule: true }),
    urlencode: {
      encode: (text: unknown) => encodeURIComponent(String(text)),
      decode(text: unknown) {
        try {
          return decodeURIComponent(String(text));
        } catch {
          return String(text);
        }
      },
    },
    "@libs/fetch": { fetchApi: web.fetch, fetchText, fetchProto },
    "@libs/novelStatus": { NovelStatus: NOVEL_STATUS },
    "@libs/filterInputs": { FilterTypes: FILTER_TYPES },
    "@libs/defaultCover": { defaultCover: "" },
    "@libs/isAbsoluteUrl": {
      isUrlAbsolute: (url: unknown) => /^(?:[a-z][\w+.-]*:)?\/\//i.test(String(url)),
    },
    "@libs/storage": storageModule(settings),
    "@libs/aes": { gcm },
    "@libs/utils": { utf8ToBytes: asBytes, bytesToUtf8: asTextOf },
    "@libs/pluginError": {
      PluginError: ERROR_CODES,
      createPluginError,
      httpError,
      checkResponse,
      isChallengeHtml,
      assertNoChallenge,
      isPluginError: (e: unknown) => (e as { name?: string } | null)?.name === "PluginError",
    },
  };
  return (name: string): unknown => {
    const key = String(name)
      .replace(/^@\/lib\//, "@libs/")
      .replace(/\.js$/, "");
    if (Object.prototype.hasOwnProperty.call(modules, key)) return modules[key];
    throw new Error(`This source needs something Harbor doesn't have (${name})`);
  };
}
