import { createContext, useContext } from "react";
import { DEFAULT_LOCALE, makeT } from "./translate";

export const I18nContext = createContext({
  locale: DEFAULT_LOCALE,
  t: makeT(DEFAULT_LOCALE),
  setLocale: () => {},
});

// { t, locale, setLocale }
export function useT() {
  return useContext(I18nContext);
}
