import { describe, expect, it } from "vitest";
import { groupByDate, isoDaysAgo, parseISODate, toISODate, todayISO } from "./dates";

describe("date helpers", () => {
  it("formats local dates zero-padded", () => {
    expect(toISODate(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect(todayISO(new Date(2026, 11, 31, 23, 59))).toBe("2026-12-31");
  });

  it("parses to local midnight", () => {
    const d = parseISODate("2026-09-03");
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 8, 3, 0]);
  });

  it("counts days back across month/year boundaries", () => {
    const now = new Date(2026, 0, 2, 10);
    expect(isoDaysAgo(0, now)).toBe("2026-01-02");
    expect(isoDaysAgo(2, now)).toBe("2025-12-31");
  });
});

describe("groupByDate", () => {
  const meals = [
    { date: "2026-09-02", time: "18:00" },
    { date: "2026-09-03", time: "08:00" },
    { date: "2026-09-02", time: "08:00" },
  ];

  it("groups oldest day first, items sorted by time", () => {
    expect(groupByDate(meals)).toEqual([
      ["2026-09-02", [{ date: "2026-09-02", time: "08:00" }, { date: "2026-09-02", time: "18:00" }]],
      ["2026-09-03", [{ date: "2026-09-03", time: "08:00" }]],
    ]);
  });

  it("can put the newest day first", () => {
    expect(groupByDate(meals, { newestFirst: true }).map(([d]) => d)).toEqual(["2026-09-03", "2026-09-02"]);
  });

  it("handles an empty list", () => {
    expect(groupByDate([])).toEqual([]);
  });
});
