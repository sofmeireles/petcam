import { useEffect, useState } from "react";
import { getStatus } from "../api";

// meal_report.py runs every 15 minutes (see README > cron); give it some slack before
// calling the data "stale" instead of just-about-to-update.
const STALE_AFTER_MS = 25 * 60 * 1000;

export default function StatusBanner() {
  const [status, setStatus] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const data = await getStatus();
        if (!cancelled) {
          setStatus(data);
          setFailed(false);
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    }

    poll();
    const id = setInterval(poll, 60_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  if (failed) {
    return <div className="banner banner--warn">⚠ Não consigo falar com o servidor.</div>;
  }

  if (!status) return null;

  const stale =
    !status.meals_updated_at ||
    Date.now() - new Date(status.meals_updated_at).getTime() > STALE_AFTER_MS;

  if (!stale && status.frigate_reachable) return null;

  const messages = [];
  if (stale) messages.push("dados de refeições desatualizados");
  if (!status.frigate_reachable) messages.push("câmara/Frigate inacessível");

  return <div className="banner banner--warn">⚠ {messages.join(" · ")}</div>;
}
