import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import CatAvatar from "../components/CatAvatar";
import GearButton from "../components/GearButton";
import MealCard from "../components/MealCard";
import PickerInput from "../components/PickerInput";
import { getMeals } from "../api";
import { groupByDate, isoDaysAgo, parseISODate, todayISO } from "../dates";
import { useConfig } from "../config";
import { useT } from "../i18n";
import { formatDate } from "../labels";

const WINDOW_DAYS = 14;

export default function History() {
  const { t, locale } = useT();
  const { cats } = useConfig();
  const [daysBack, setDaysBack] = useState(WINDOW_DAYS);
  const [meals, setMeals] = useState(null);
  const [error, setError] = useState(null);
  const [picked, setPicked] = useState("");
  const dayRefs = useRef(new Map());
  const pendingScrollTo = useRef(null);
  const today = todayISO();

  useEffect(() => {
    let cancelled = false;
    getMeals({ from: isoDaysAgo(daysBack - 1, parseISODate(today)), to: today })
      .then((data) => {
        if (!cancelled) setMeals(data.meals);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [daysBack, today]);

  // newest day first
  const days = useMemo(() => (meals ? groupByDate(meals, { newestFirst: true }) : []), [meals]);

  useEffect(() => {
    const target = pendingScrollTo.current;
    if (!target) return;
    const el = dayRefs.current.get(target);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      pendingScrollTo.current = null;
    }
  }, [days]);

  function handleDatePick(e) {
    const val = e.target.value;
    setPicked(val);
    if (!val) return;
    const offset = Math.round((new Date(today) - new Date(val)) / 86_400_000);
    if (offset > daysBack - 1) {
      pendingScrollTo.current = val;
      setDaysBack(offset + 1);
    } else {
      const el = dayRefs.current.get(val);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  return (
    <section className="screen">
      <header className="screen__header">
        <h1 className="screen__title screen__title--small">{t("history.title")}</h1>
        <div className="screen__cats">
          {cats.map((cat) => (
            <CatAvatar key={cat.id} cat={cat} size={34} />
          ))}
          <GearButton />
        </div>
      </header>

      <div className="jump-row">
        {/* Our own placeholder: an empty date input renders blank on Android. */}
        <PickerInput
          wrapClassName="date-picker-wrap"
          type="date"
          className={picked ? "date-picker" : "date-picker date-picker--empty"}
          max={today}
          value={picked}
          onChange={handleDatePick}
        >
          {!picked && <span className="date-picker-wrap__placeholder">{t("history.jumpTo")}</span>}
        </PickerInput>
        <Link className="hoje-chip" to="/">
          {t("history.todayChip")}
        </Link>
      </div>

      {error && <p className="error">{t("history.error")}</p>}
      {!meals && !error && <p className="loading">{t("common.loading")}</p>}
      {meals && (
        <>
          <div className="history-days">
            {days.map(([date, dayMeals]) => (
              <div className="history-day" key={date} ref={(el) => dayRefs.current.set(date, el)}>
                <div className="history-day__label">{formatDate(date, locale)}</div>
                <div className="history-day__meals">
                  {dayMeals.map((meal) => (
                    <MealCard key={meal.time} meal={meal} compact />
                  ))}
                </div>
              </div>
            ))}
          </div>
          <button type="button" className="load-more" onClick={() => setDaysBack((n) => n + WINDOW_DAYS)}>
            {t("history.loadMore")}
          </button>
        </>
      )}
    </section>
  );
}
