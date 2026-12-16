const CATALOGUE =
  "https://raw.githubusercontent.com/Seanime-contributions/Seanime-Providers/refs/heads/main/src/manga";

export type RecommendedExtension = { id: string; name: string; pitch: string; url: string };

/** Offered, never added on their own. Atsumaru is left out on purpose: it serves pages out of order. */
export const RECOMMENDED_EXTENSIONS: RecommendedExtension[] = [
  {
    id: "sx-dipland-mangafire",
    name: "MangaFire",
    pitch: "The largest catalogue, in several languages.",
    url: `${CATALOGUE}/mangafire/manifest.json`,
  },
  {
    id: "sx-chikari",
    name: "Chikari",
    pitch: "Quick, with new chapters in English.",
    url: `${CATALOGUE}/chikari/manifest.json`,
  },
];
