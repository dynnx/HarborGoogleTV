import type { BigPictureTabKind } from "@/lib/big-picture";
import { cleanNumber, refuse, type LinkAnswer } from "./types";

/** The keys of a television's remote a phone can press. */
export const LINK_KEYS = ["up", "down", "left", "right", "select", "back"] as const;
export type LinkKey = (typeof LINK_KEYS)[number];

const PAGES: readonly BigPictureTabKind[] = [
  "home",
  "discover",
  "movies",
  "shows",
  "anime",
  "live",
  "sports",
  "search",
  "library",
  "manga",
  "settings",
];

const MAX_TEXT = 2_000;

/** The text field under the ring. A secret one never says what is in it. */
export type LinkTyping = { label: string; secret: boolean; value: string | null };

export type LinkControl = {
  press: (key: LinkKey) => void;
  page: (page: BigPictureTabKind) => void;
  /** 1 louder, -1 quieter, 0 mutes or unmutes. */
  volume: (step: -1 | 0 | 1) => void;
  type: (text: string) => boolean;
  done: () => void;
};

/** "other" when the command is about the player, which answers for itself. */
export function controlCommand(
  control: LinkControl,
  command: string,
  body: Record<string, unknown>,
): LinkAnswer | null | "other" {
  const id = typeof body.id === "string" ? body.id : "";
  switch (command) {
    case "key": {
      const key = LINK_KEYS.find((k) => k === id);
      if (!key) return refuse(400, "invalid", "Unknown key.");
      control.press(key);
      return null;
    }
    case "page": {
      const page = PAGES.find((p) => p === id);
      if (!page) return refuse(400, "invalid", "Unknown page.");
      control.page(page);
      return null;
    }
    case "volume":
      control.volume(Math.sign(cleanNumber(body.value) ?? 0) as -1 | 0 | 1);
      return null;
    case "text": {
      if (typeof body.text !== "string" || body.text.length > MAX_TEXT)
        return refuse(400, "invalid", "That text can't be typed.");
      // eslint-disable-next-line no-control-regex
      const text = body.text.replace(/[\u0000-\u001f\u007f-\u009f]/g, "");
      return control.type(text)
        ? null
        : refuse(409, "no-field", "There is no text field open on the TV.");
    }
    case "textDone":
      control.done();
      return null;
    default:
      return "other";
  }
}

function field(): HTMLInputElement | null {
  const el = document.activeElement;
  if (!(el instanceof HTMLInputElement) || el.disabled) return null;
  return ["text", "search", "password", "url", "email", ""].includes(el.type) ? el : null;
}

export function readTyping(): LinkTyping | null {
  const el = field();
  if (!el) return null;
  // A revealed key is a plain field on the television and still nobody else's.
  const secret = el.type === "password" || el.hasAttribute("data-bp-secret");
  return {
    label: (el.getAttribute("aria-label") || el.placeholder || "").slice(0, 120),
    secret,
    value: secret ? null : el.value.slice(0, MAX_TEXT),
  };
}

export function typeText(text: string): boolean {
  const el = field();
  if (!el) return false;
  // The setter React listens behind, or the page would not hear of it.
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, text);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
}
