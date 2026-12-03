import { describe, expect, it } from "vitest";
import { toCats } from "./cats";
import { makeT } from "./i18n/translate";
import { badgeText, catRows, fmtOverdue, mealState } from "./mealState";

const cats = toCats([
  { name: "Zuko", classifier: "black", bowl: "right_bowl", color: "#222" },
  { name: "Mochi", classifier: "orange/white", bowl: "left_bowl", color: "orange" },
]);
const t = makeT("en");
const pt = makeT("pt");

const meal = (overrides) => ({ date: "2026-09-03", time: "08:00", status: "eaten", diners: [], ...overrides });
const at = (iso) => new Date(iso); // local time, no Z

describe("mealState", () => {
  it("passes through pending/unknown/missed", () => {
    expect(mealState(meal({ status: "pending" }))).toBe("pending");
    expect(mealState(meal({ status: "unknown" }))).toBe("unknown");
    expect(mealState(meal({ status: "missed" }))).toBe("missed");
  });

  it("counts distinct cats for eaten meals", () => {
    expect(mealState(meal({ diners: [{ cat: "black" }] }))).toBe("one");
    expect(mealState(meal({ diners: [{ cat: "black" }, { cat: "black" }] }))).toBe("one");
    expect(mealState(meal({ diners: [{ cat: "black" }, { cat: "orange/white" }] }))).toBe("both");
  });
});

describe("catRows", () => {
  it("returns one row per cat, in config order", () => {
    const rows = catRows(meal({ diners: [{ cat: "orange/white", bowl: "left_bowl", mismatch: true }] }), cats);
    expect(rows.map((r) => r.name)).toEqual(["Zuko", "Mochi"]);
    expect(rows[0]).toMatchObject({ ate: false, bowl: null, mismatch: false });
    expect(rows[1]).toMatchObject({ ate: true, bowl: "left_bowl", mismatch: true });
  });

  it("handles missing diners", () => {
    expect(catRows(meal({ diners: undefined }), cats).every((r) => !r.ate)).toBe(true);
  });
});

describe("badgeText", () => {
  const now = at("2026-09-03T09:30:00");

  it("both / one, per locale", () => {
    const both = meal({ diners: [{ cat: "black" }, { cat: "orange/white" }] });
    expect(badgeText(both, cats, t, now)).toBe("BOTH ATE!");
    expect(badgeText(both, cats, pt, now)).toBe("OS DOIS COMERAM!");
    const one = meal({ diners: [{ cat: "orange/white" }] });
    expect(badgeText(one, cats, t, now)).toBe("ONLY MOCHI ATE");
    expect(badgeText(one, cats, pt, now)).toBe("SÓ O MOCHI COMEU");
  });

  it("missed today shows the overdue duration, earlier days just MISSED", () => {
    expect(badgeText(meal({ status: "missed" }), cats, t, now)).toBe("+1H30");
    expect(badgeText(meal({ status: "missed", date: "2026-09-02" }), cats, t, now)).toBe("MISSED");
  });

  it("unknown is CHECKING within the grace period, NO DATA after", () => {
    const unknown = meal({ status: "unknown" });
    expect(badgeText(unknown, cats, t, at("2026-09-03T08:19:00"))).toBe("CHECKING…");
    expect(badgeText(unknown, cats, t, at("2026-09-03T08:20:00"))).toBe("NO DATA");
    expect(badgeText(unknown, cats, pt, at("2026-09-03T08:05:00"))).toBe("A VERIFICAR…");
  });

  it("pending has no badge", () => {
    expect(badgeText(meal({ status: "pending" }), cats, t, now)).toBe("");
  });
});

describe("fmtOverdue", () => {
  it("formats hours and zero-padded minutes", () => {
    expect(fmtOverdue(5 * 60_000)).toBe("+0H05");
    expect(fmtOverdue(125 * 60_000)).toBe("+2H05");
  });
});
