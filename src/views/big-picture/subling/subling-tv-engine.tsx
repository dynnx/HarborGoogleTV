import { useEffect, useState } from "react";
import { engineClosed, installSublingHost } from "@/lib/subling/host";
import { useSublingEngineOn } from "@/lib/subling/tv/engine";

/** Subling's background page. Here only while something on screen uses it. */
export function SublingTvEngine() {
  const on = useSublingEngineOn();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!on) return;
    installSublingHost();
    setReady(true);
    return () => {
      setReady(false);
      engineClosed();
    };
  }, [on]);

  if (!on || !ready) return null;
  return (
    <iframe
      title="Subling"
      src="/subling/host/tv-engine.html"
      aria-hidden
      tabIndex={-1}
      className="pointer-events-none fixed bottom-0 end-0 h-1 w-1 opacity-0"
    />
  );
}
