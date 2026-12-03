import { describe, expect, it } from "vitest";
import en from "./en";
import pt from "./pt";
import { makeT, resolveLocale } from "./translate";

describe("t", () => {
  it("interpolates {vars}", () => {
    expect(makeT("en")("meal.badge.one", { name: "ZUKO" })).toBe("ONLY ZUKO ATE");
    expect(makeT("pt")("detail.catAte", { name: "Mochi" })).toBe("Mochi comeu");
  });

  it("leaves placeholders without a matching var untouched", () => {
    expect(makeT("en")("meal.badge.one", {})).toBe("ONLY {name} ATE");
  });

  it("falls back to the key for unknown keys (e.g. server error messages)", () => {
    expect(makeT("pt")("endpoint em falta")).toBe("endpoint em falta");
  });

  it("falls back to English for an unknown locale", () => {
    expect(makeT("xx")("nav.today")).toBe("TODAY");
  });

  it("does not return non-string entries", () => {
    expect(makeT("en")("date.months")).toBe("date.months");
  });
});

describe("locales", () => {
  it("pt has exactly the same keys as en", () => {
    expect(Object.keys(pt).sort()).toEqual(Object.keys(en).sort());
  });
});

describe("resolveLocale", () => {
  it("prefers a valid saved choice", () => {
    expect(resolveLocale("en", "pt-PT")).toBe("en");
    expect(resolveLocale("pt", "en-US")).toBe("pt");
  });

  it("falls back to the browser language, then English", () => {
    expect(resolveLocale(null, "pt-BR")).toBe("pt");
    expect(resolveLocale("xx", "PT")).toBe("pt");
    expect(resolveLocale(null, "fr-FR")).toBe("en");
    expect(resolveLocale(null, undefined)).toBe("en");
  });
});
