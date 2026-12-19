import { useCallback, useEffect, useState } from "react";
import { subling, type SublingReview } from "@/lib/subling/tv/engine";
import { saySubling, stopSublingVoice } from "@/lib/subling/tv/voice";
import { useBpT } from "../bp-i18n";
import { SL_TEXT, SlButtons, SlPage } from "./bp-subling-parts";

/** The sentence with the card's word in it marked, or the word alone. */
function Marked({ sentence, word }: { sentence: string; word: string }) {
  const at = sentence.toLocaleLowerCase().indexOf(word.toLocaleLowerCase());
  if (!sentence || at < 0) return <>{sentence || word}</>;
  return (
    <>
      {sentence.slice(0, at)}
      <span className="underline decoration-2 underline-offset-[0.2em]">
        {sentence.slice(at, at + word.length)}
      </span>
      {sentence.slice(at + word.length)}
    </>
  );
}

export function BpSublingReview({
  lang,
  title,
  onBack,
}: {
  lang: string;
  title: string;
  onBack: () => void;
}) {
  const t = useBpT();
  const [now, setNow] = useState<SublingReview | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const next = await subling.next(lang);
      setOpen(false);
      setNow(next);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [lang]);

  useEffect(() => {
    void load();
    return stopSublingVoice;
  }, [load]);

  const card = now?.card ?? null;
  const grade = async (value: number) => {
    if (!card || busy) return;
    setBusy(true);
    stopSublingVoice();
    try {
      await subling.grade(card.id, value);
      await load();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const subtitle = failed
    ? t("Subling did not answer. Go back and try again.")
    : now && !card
      ? t("Done for today.")
      : card
        ? t("{count} left", { count: now?.left ?? 0 })
        : undefined;
  const say = () => void saySubling(card?.sentence || card?.word || "", lang).catch(() => {});
  const grades = [t("Again"), t("Hard"), t("Good"), t("Easy")];

  return (
    <SlPage
      title={title}
      subtitle={subtitle}
      back={t("My words and cards")}
      onBack={onBack}
      ready={card ? `${card.id}:${now?.left}:${open}` : false}
    >
      {card && (
        <>
          <p
            lang={lang}
            dir="auto"
            className="text-[clamp(24px,4.4vh,50px)] font-medium leading-[1.35] text-ink"
          >
            <Marked sentence={card.sentence ?? ""} word={card.word} />
          </p>
          {open && (
            <div dir="auto" className="flex flex-col gap-[0.6vh]">
              <p className="text-[clamp(19px,3.2vh,36px)] leading-[1.35] text-ink">
                {[card.word, card.reading].filter(Boolean).join(" · ")}
              </p>
              <p className="text-[clamp(17px,2.8vh,31px)] leading-[1.4] text-ink">
                {card.wordTranslation || card.definition}
              </p>
              {card.sentenceTranslation && <p className={SL_TEXT}>{card.sentenceTranslation}</p>}
            </div>
          )}
          <SlButtons
            key={open ? "answers" : "ask"}
            list={
              open
                ? [
                    ...grades.map((label, i) => ({
                      label: now?.buttons[i] ? `${label} · ${now.buttons[i]}` : label,
                      main: i === 2,
                      onPress: () => void grade(i + 1),
                    })),
                    { label: t("Hear it"), onPress: say },
                  ]
                : [
                    { label: t("Show the answer"), main: true, onPress: () => setOpen(true) },
                    { label: t("Hear it"), onPress: say },
                  ]
            }
          />
        </>
      )}
    </SlPage>
  );
}
