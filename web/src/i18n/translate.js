// Pure lookup/interpolation, no React — so non-component code (mealState, labels) and tests
// can use it directly. To add a language: add a <code>.js next to en.js and list it here.

import en from "./en";
import pt from "./pt";

const MESSAGES = { en, pt };

// Shown in the Settings language picker, each in its own language.
export const LOCALES = [
  { code: "en", name: "English" },
  { code: "pt", name: "Português" },
];

export const DEFAULT_LOCALE = "en";

export function isLocale(code) {
  return Object.hasOwn(MESSAGES, code);
}

// Saved choice → browser language ("pt", "pt-PT", "pt-BR" → pt) → English.
export function resolveLocale(saved, navigatorLanguage) {
  if (isLocale(saved)) return saved;
  const base = (navigatorLanguage || "").toLowerCase().split("-")[0];
  return isLocale(base) ? base : DEFAULT_LOCALE;
}

// Raw entry (string or array) — falls back to English, then undefined.
export function lookup(locale, key) {
  return MESSAGES[locale]?.[key] ?? MESSAGES[DEFAULT_LOCALE][key];
}

// t(key, vars): "{name}" placeholders are filled from vars; placeholders without a matching
// var are left as-is. An unknown key returns the key itself, which is also what lets callers
// pass through an error message that may or may not be a translation key.
export function makeT(locale) {
  return (key, vars) => {
    const msg = lookup(locale, key);
    if (typeof msg !== "string") return key;
    if (!vars) return msg;
    return msg.replace(/\{(\w+)\}/g, (match, name) => (Object.hasOwn(vars, name) ? String(vars[name]) : match));
  };
}
