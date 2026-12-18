import { canonical, type Json, type SyncLine } from "./sync";
import {
  OWN_COLORS,
  ownThemeName,
  readArt,
  readPortable,
  sharedThemes,
  toCustomTheme,
  type ThemeStores,
} from "./theme-share";

/** Studio's other colours travel as Studio with the look beside it, for apps that only have the one. */
const STUDIO_LOOKS = ["studio-grey"];

const tail = (key: string): string => key.slice(key.indexOf("|") + 1);

/** Tells pictures apart without holding on to them. */
export function pictureStamp(image: string): string {
  let a = 5381;
  const step = Math.max(1, Math.floor(image.length / 4000));
  for (let i = 0; i < image.length; i += step) a = Math.imul(a, 33) ^ image.charCodeAt(i);
  return `${image.length}.${(a >>> 0).toString(36)}`;
}

export function themeLines(stores: ThemeStores): SyncLine[] {
  return [
    {
      key: "theme|",
      read: () =>
        stores.loaded()
          ? Object.fromEntries(
              sharedThemes(stores).map(({ theme }) => [
                `theme|${theme.id}`,
                theme as unknown as Json,
              ]),
            )
          : null,
      mark: (value) => canonical(value).toLowerCase(),
      write: (changes) => {
        for (const [key, value] of Object.entries(changes)) {
          const id = tail(key);
          const held = stores.themes().find((theme) => theme.id === id);
          if (value === null) {
            if (held) stores.remove(id);
            continue;
          }
          const theme = readPortable(value);
          // Another computer's own colours are its own; these here are set in Appearance.
          if (!theme || theme.id !== id || (id === OWN_COLORS && stores.own())) continue;
          stores.save(toCustomTheme(theme, held));
        }
      },
    },
    {
      key: "theme.art|",
      read: () =>
        stores.loaded()
          ? Object.fromEntries(
              sharedThemes(stores).flatMap(({ theme, image }) =>
                image && stores.jpeg(theme.id)
                  ? [[`theme.art|${theme.id}`, pictureStamp(image)]]
                  : [],
              ),
            )
          : null,
      // A picture still being made, or one that can't be reached now, isn't a removed one.
      away: (key) =>
        sharedThemes(stores).some(({ theme, image }) => image && theme.id === tail(key)),
      load: (key) => {
        const jpeg = stores.jpeg(tail(key));
        return jpeg ? { jpeg } : undefined;
      },
      write: (changes) => {
        for (const [key, value] of Object.entries(changes)) {
          const held = stores.themes().find((theme) => theme.id === tail(key));
          const image = readArt(value);
          if (held && image)
            stores.save({ ...held, background: { dim: held.background?.dim ?? 0.65, image } });
        }
      },
    },
    {
      key: "theme.use",
      read: (): Record<string, Json> | null => {
        if (!stores.loaded() || !stores.follows()) return null;
        const active = stores.active();
        if (STUDIO_LOOKS.includes(active)) return { "theme.use": { id: "studio", look: active } };
        return { "theme.use": { id: active === "custom" ? OWN_COLORS : active } };
      },
      write: (changes) => {
        const value = changes["theme.use"];
        if (!stores.follows() || !value || typeof value !== "object" || Array.isArray(value))
          return;
        if (typeof value.id !== "string") return;
        const look = typeof value.look === "string" && stores.known(value.look) ? value.look : null;
        const id =
          look ?? (value.id === OWN_COLORS && stores.own() ? "custom" : ownThemeName(value.id));
        // A theme this app doesn't have leaves the one in use alone.
        if ((id === "custom" || stores.known(id)) && id !== stores.active()) stores.use(id);
      },
    },
  ];
}
