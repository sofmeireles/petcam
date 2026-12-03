import { useEffect, useState } from "react";
import CatAvatar from "../components/CatAvatar";
import GearButton from "../components/GearButton";
import MealCard from "../components/MealCard";
import WeekOverview from "../components/WeekOverview";
import { getMeals } from "../api";
import { isoDaysAgo, todayISO } from "../dates";
import { useConfig } from "../config";
import { useT } from "../i18n";
import { formatDate } from "../labels";

// The page can stay open (installed PWA) for days — refresh on return and periodically, and
// let `today` roll over at midnight with it.
const REFRESH_MS = 5 * 60_000;

export default function Today() {
  const { t, locale } = useT();
  const { cats } = useConfig();
  const [today, setToday] = useState(() => todayISO());
  const [meals, setMeals] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    let latest = 0;

    async function refresh() {
      const request = ++latest;
      const now = new Date();
      const day = todayISO(now);
      try {
        const data = await getMeals({ from: isoDaysAgo(6, now), to: day });
        if (cancelled || request !== latest) return; // a newer refresh superseded this one
        setToday(day);
        setMeals(data.meals);
        setError(null);
      } catch (err) {
        if (cancelled || request !== latest) return;
        setError(err.message);
      }
    }

    function onVisibilityChange() {
      if (document.visibilityState === "visible") refresh();
    }

    refresh();
    const id = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("focus", refresh);
    return () => {
      cancelled = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  const todayMeals = meals ? meals.filter((m) => m.date === today) : null;

  return (
    <section className="screen">
      <header className="screen__header">
        <h1 className="screen__title">{t("today.title")}</h1>
        <div className="screen__cats">
          {cats.map((cat) => (
            <CatAvatar key={cat.id} cat={cat} size={34} />
          ))}
          <GearButton />
        </div>
      </header>
      <div className="screen__date">{formatDate(today, locale)}</div>

      {/* A failed background refresh keeps showing the last good data (StatusBanner already
          flags the server as unreachable). */}
      {error && !meals && <p className="error">{t("today.error")}</p>}
      {!meals && !error && <p className="loading">{t("common.loading")}</p>}
      {todayMeals && (
        <div className="today-meals">
          {todayMeals.map((meal) => (
            <MealCard key={meal.time} meal={meal} />
          ))}
        </div>
      )}
      {meals && <WeekOverview meals={meals} today={today} />}
    </section>
  );
}
