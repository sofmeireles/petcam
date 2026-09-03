import { useEffect, useState } from "react";

// Forces a re-render every 60s so anything computed off `new Date()` (the overdue duration on
// a missed meal, mainly) stays live without the user having to refresh — mirrors the
// setInterval(() => forceUpdate(), 60000) in the design prototype.
export default function useMinuteTick() {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 60_000);
    return () => clearInterval(id);
  }, []);

  return tick;
}
