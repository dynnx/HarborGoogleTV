import { useState } from "react";
import { useSettings } from "@/lib/settings";
import { sublingTvPatch } from "@/lib/subling/tv/config";
import { askForSublingTrack } from "@/lib/subling/tv/session";
import { useBpT } from "../bp-i18n";
import { bpSublingOptions } from "../subling/bp-subling-settings";
import { Chip, Row, useBpSubText } from "./bp-subtitle-parts";

/** Subtitles > Subling in the player: on and off, and everything that changes the line. */
export function BpSublingLane() {
  const t = useBpT();
  const css = useBpSubText();
  const { settings, update } = useSettings();
  const [open, setOpen] = useState<string | null>(null);
  // The row whose list was opened last: its chips are swapped under the ring, which goes to the seed.
  const [used, setUsed] = useState<string | null>(null);
  const options = bpSublingOptions(settings, t);
  const [first, ...rest] = options;

  const set = (id: string, value: string) => {
    if ((id === "subling:on" && value === "on") || id === "subling:learning") askForSublingTrack();
    update({ sublingTv: sublingTvPatch(settings, id.slice(8), value) });
  };

  return (
    <>
      <p className={css.muted}>
        {t(
          "Two lines: the language you are learning and your own. Press Up on a line to go through its words.",
        )}
      </p>
      {[first, ...rest].map((option) => {
        const long = option.options.length > 6;
        const now = option.options.find((o) => o.value === option.value);
        return (
          <Row key={option.id}>
            <span className={css.label}>{option.label}</span>
            {long && open !== option.id ? (
              <Chip
                label={now?.label ?? option.value}
                on
                seed={used === option.id}
                onPress={() => {
                  setUsed(option.id);
                  setOpen(option.id);
                }}
              />
            ) : (
              option.options.map((o) => (
                <Chip
                  key={o.value}
                  label={o.label}
                  on={o.value === option.value}
                  seed={
                    used
                      ? used === option.id && o.value === option.value
                      : option === first && o.value === "on"
                  }
                  onPress={() => {
                    if (o.value !== option.value) set(option.id, o.value);
                    setOpen(null);
                  }}
                />
              ))
            )}
          </Row>
        );
      })}
    </>
  );
}
