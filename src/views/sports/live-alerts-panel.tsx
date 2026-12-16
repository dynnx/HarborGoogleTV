import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { Bell, BellRing, Plus } from "lucide-react";
import { useT } from "@/lib/i18n";
import { ensureDesktopNotifyPermission } from "@/lib/calendar";
import {
  fetchLiveChannels,
  OFFICIAL_TWITCH_CHANNELS,
  readLiveAlerts,
  subscribeLiveAlerts,
  toggleLiveAlert,
  twitchLogin,
  type TwitchChannel,
} from "@/lib/sports/live-alerts";
import type { EsportsStream } from "@/lib/sports/esports-streams";
import "./live-alerts-panel.css";

/** Twitch channels to be told about when they go live, with who is on air now. */
export function LiveAlertsPanel({ onWatch }: { onWatch: (stream: EsportsStream) => void }) {
  const t = useT();
  const { followed } = useSyncExternalStore(subscribeLiveAlerts, readLiveAlerts);
  const [live, setLive] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [text, setText] = useState("");
  const [notice, setNotice] = useState("");
  const channels = [
    ...followed,
    ...OFFICIAL_TWITCH_CHANNELS.filter(
      (channel) => !followed.some((item) => item.login === channel.login),
    ),
  ];
  const logins = channels
    .map((channel) => channel.login)
    .sort()
    .join(",");
  useEffect(() => {
    const controller = new AbortController();
    const load = () =>
      fetchLiveChannels(logins.split(","), controller.signal).then((value) => {
        if (!controller.signal.aborted) setLive(value);
      });
    void load();
    const timer = setInterval(() => void load(), 120_000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [logins]);
  const toggle = async (channel: TwitchChannel) => {
    const adding = !followed.some((item) => item.login === channel.login);
    toggleLiveAlert(channel, live.get(channel.login));
    setNotice(
      adding && !(await ensureDesktopNotifyPermission())
        ? t("Allow notifications for Harbor in your system settings to receive these.")
        : "",
    );
  };
  const add = (event: FormEvent) => {
    event.preventDefault();
    const login = twitchLogin(text);
    if (!login) {
      setNotice(t("That is not a Twitch channel name."));
      return;
    }
    setText("");
    if (followed.some((item) => item.login === login)) return;
    const known = OFFICIAL_TWITCH_CHANNELS.find((item) => item.login === login);
    void toggle(known ?? { login, name: login });
  };
  return (
    <section className="ea-live-alerts">
      <div className="ea-board-heading">
        <div>
          <h3>{t("Live alerts")}</h3>
          <p>{t("A notification when a Twitch channel goes live, while Harbor is open.")}</p>
        </div>
        <form className="ea-filters" onSubmit={add}>
          <label>
            <Plus size={16} />
            <input
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={t("Add a Twitch channel")}
              aria-label={t("Add a Twitch channel")}
              spellCheck={false}
            />
          </label>
          <button className="sh-button" disabled={!text.trim()}>
            {t("Add")}
          </button>
        </form>
      </div>
      {notice && (
        <p className="ea-live-alerts-notice" role="status">
          {notice}
        </p>
      )}
      <ul>
        {channels.map((channel) => {
          const on = followed.some((item) => item.login === channel.login);
          return (
            <li key={channel.login}>
              <button
                type="button"
                className="ea-live-alerts-open"
                onClick={() =>
                  onWatch({
                    title: channel.name,
                    url: `https://www.twitch.tv/${channel.login}`,
                    platform: "twitch",
                  })
                }
              >
                <strong>{channel.name}</strong>
                <small>
                  {live.get(channel.login) ? (
                    <span className="sh-live">{t("Live")}</span>
                  ) : (
                    channel.login
                  )}
                </small>
              </button>
              <button
                type="button"
                className="sh-icon"
                aria-pressed={on}
                aria-label={t("Tell me when {name} is live", { name: channel.name })}
                title={t("Tell me when {name} is live", { name: channel.name })}
                onClick={() => void toggle(channel)}
              >
                {on ? <BellRing size={17} /> : <Bell size={17} />}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
