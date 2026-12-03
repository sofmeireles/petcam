import { useEffect, useState } from "react";
import { getStatus } from "../api";
import { useT } from "../i18n";

// meal_report.py runs every 15 minutes (see README > Scheduling it automatically); give it some slack before
// calling the data "stale" instead of just-about-to-update.
const STALE_AFTER_MS = 25 * 60 * 1000;

export default function StatusBanner() {
  const { t } = useT();
  const [status, setStatus] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      try {
        const data = await getStatus();
        if (!cancelled) {
          // Staleness is judged at poll time (once a minute is plenty) rather than during render.
          setStatus({ ...data, checkedAt: Date.now() });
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
    return <div className="banner banner--warn">⚠ {t("status.offline")}</div>;
  }

  if (!status) return null;

  const stale =
    !status.meals_updated_at ||
    status.checkedAt - new Date(status.meals_updated_at).getTime() > STALE_AFTER_MS;

  if (!stale && status.frigate_reachable) return null;

  const messages = [];
  if (stale) messages.push(t("status.stale"));
  if (!status.frigate_reachable) messages.push(t("status.cameraDown"));

  return <div className="banner banner--warn">⚠ {messages.join(" · ")}</div>;
}
