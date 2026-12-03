import { useEffect, useMemo, useState } from "react";
import { I18nContext } from "./context";
import { makeT, resolveLocale } from "./translate";

const STORAGE_KEY = "petcam.locale";

// localStorage can throw (private mode, blocked storage) — the choice just won't persist then.
function readSaved() {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function save(locale) {
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // ignore
  }
}

export default function I18nProvider({ children }) {
  const [locale, setLocaleState] = useState(() => resolveLocale(readSaved(), navigator.language));

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const value = useMemo(
    () => ({
      locale,
      t: makeT(locale),
      setLocale(next) {
        save(next);
        setLocaleState(next);
      },
    }),
    [locale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
