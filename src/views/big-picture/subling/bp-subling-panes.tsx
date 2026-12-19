import { useCallback, useEffect, useState } from "react";
import { useSettings } from "@/lib/settings";
import { sublingLanguageName, sublingTvOf } from "@/lib/subling/tv/config";
import { subling, type SublingDeck, type SublingListed } from "@/lib/subling/tv/engine";
import { useSublingSession } from "@/lib/subling/tv/session";
import { saySubling, stopSublingVoice } from "@/lib/subling/tv/voice";
import { pushBpBack } from "../bp-back";
import { useBpT } from "../bp-i18n";
import { BpSublingReview } from "./bp-subling-review";
import { SL_TEXT, SlPage, SlRow, SlRows } from "./bp-subling-parts";

export { BpSublingSync } from "./bp-subling-sync";

const SHOWN = 60;

type View = { at: "home" } | { at: "review"; lang: string } | { at: "list"; list: ListId };
type ListId = "cards" | "history" | "lines";

type Counts = { learning: number; known: number; decks: SublingDeck[] };

/** Settings > Subling > My words and cards. */
export function BpSublingWords({ onBack }: { onBack: () => void }) {
  const t = useBpT();
  const { settings, update } = useSettings();
  const cfg = sublingTvOf(settings);
  useSublingSession(true, settings, update);
  const [view, setView] = useState<View>({ at: "home" });
  const [counts, setCounts] = useState<Counts | null>(null);
  const [failed, setFailed] = useState(false);
  const home = useCallback(() => setView({ at: "home" }), []);
  const atHome = view.at === "home";

  useEffect(() => {
    if (!atHome) return pushBpBack(() => (home(), true));
    let live = true;
    subling.counts(cfg.learning).then(
      (c) => live && (setCounts(c), setFailed(false)),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [atHome, home, cfg.learning]);

  const name = (code: string) => sublingLanguageName(code, settings.uiLanguage);

  if (view.at === "review") {
    return <BpSublingReview lang={view.lang} title={name(view.lang)} onBack={home} />;
  }
  if (view.at === "list") return <SlList list={view.list} onBack={home} />;

  const total = counts ? counts.known + counts.learning : 0;
  return (
    <SlPage
      title={t("My words and cards")}
      subtitle={
        failed
          ? t("Subling did not answer. Go back and try again.")
          : counts
            ? t("{language}: {total} words, {known} known and {learning} learning", {
                language: name(cfg.learning),
                total,
                known: counts.known,
                learning: counts.learning,
              })
            : undefined
      }
      onBack={onBack}
      ready={!!counts}
    >
      {counts && (
        <SlRows>
          {counts.decks.map((deck, i) => (
            <SlRow
              key={deck.lang}
              id={`review:${deck.lang}`}
              title={t("Review {language} cards", { language: name(deck.lang) })}
              detail={t("{count} cards", { count: deck.total })}
              value={deck.due > 0 ? t("{count} due", { count: deck.due }) : t("Done for today")}
              autofocus={i === 0}
              onPress={() => setView({ at: "review", lang: deck.lang })}
            />
          ))}
          <SlRow
            id="cards"
            title={t("Saved cards")}
            autofocus={counts.decks.length === 0}
            onPress={() => setView({ at: "list", list: "cards" })}
          />
          <SlRow
            id="history"
            title={t("Words you looked up")}
            onPress={() => setView({ at: "list", list: "history" })}
          />
          <SlRow
            id="lines"
            title={t("Lines you kept")}
            onPress={() => setView({ at: "list", list: "lines" })}
          />
        </SlRows>
      )}
      <p className={SL_TEXT}>
        {t(
          "While you watch, press Up on a subtitle line, then OK on a word. Lines and words you open are sent to the translators and dictionaries Subling uses: Google Translate, Microsoft Translator, MyMemory, Wiktionary, Tatoeba and Jisho.",
        )}
      </p>
    </SlPage>
  );
}

type Item = { id: string; title: string; detail: string; say: string; lang: string };

const listed = (x: SublingListed, lang: string): Item => ({
  id: x.id,
  title: x.word,
  detail: [x.translation, x.sentence, x.title].filter(Boolean).join(" · "),
  say: x.word,
  lang,
});

function SlList({ list, onBack }: { list: ListId; onBack: () => void }) {
  const t = useBpT();
  const { settings } = useSettings();
  const { learning } = sublingTvOf(settings);
  const [items, setItems] = useState<Item[] | null>(null);
  const [armed, setArmed] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const load = async (): Promise<Item[]> => {
      if (list === "history") return (await subling.history()).map((x) => listed(x, learning));
      if (list === "lines") return (await subling.lines()).map((x) => listed(x, learning));
      return (await subling.cards()).map((c) => ({
        id: c.id,
        title: c.word,
        detail: [c.wordTranslation, c.sentence].filter(Boolean).join(" · "),
        say: c.word,
        lang: c.lang,
      }));
    };
    load().then(
      (got) => live && setItems(got),
      () => live && setItems([]),
    );
    return () => {
      live = false;
      stopSublingVoice();
    };
  }, [list, learning]);

  const press = (item: Item) => {
    if (list === "history") return void saySubling(item.say, item.lang).catch(() => {});
    // A first press says it, and the row then says what a second one does.
    if (armed !== item.id) {
      setArmed(item.id);
      void saySubling(item.say, item.lang).catch(() => {});
      return;
    }
    setArmed(null);
    const gone = list === "cards" ? subling.removeCard(item.id) : subling.dropLine(item.id);
    void gone.then(
      () => setItems((now) => now && now.filter((x) => x.id !== item.id)),
      () => {},
    );
  };

  const title =
    list === "cards"
      ? t("Saved cards")
      : list === "history"
        ? t("Words you looked up")
        : t("Lines you kept");
  return (
    <SlPage
      title={title}
      subtitle={items?.length === 0 ? t("Nothing here yet.") : undefined}
      back={t("My words and cards")}
      onBack={onBack}
      ready={!!items && items.length > 0}
    >
      {items && items.length > 0 && (
        <SlRows>
          {items.slice(0, SHOWN).map((item, i) => (
            <SlRow
              key={item.id}
              id={`item:${item.id}`}
              title={item.title}
              detail={item.detail}
              value={armed === item.id ? t("Press again to remove") : undefined}
              autofocus={i === 0}
              onPress={() => press(item)}
            />
          ))}
        </SlRows>
      )}
    </SlPage>
  );
}
