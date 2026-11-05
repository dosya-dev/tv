import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { chooseLocale, hasChoice, resolveLocale, startLocale, type Locale } from "./index";

interface LocaleState {
  locale: Locale;
  /** True when the viewer picked a language; false = following the TV. */
  chosen: boolean;
  /** Pick a language, or null to follow the TV again. */
  choose(l: Locale | null): Promise<void>;
}

const LocaleContext = createContext<LocaleState | null>(null);

export function useLocaleState(): LocaleState {
  const s = useContext(LocaleContext);
  if (!s) throw new Error("useLocaleState outside LocaleRoot");
  return s;
}

/**
 * Starts the TV's language before anything renders, and remounts the app
 * when it changes (every t() call re-runs in the new language). A change of
 * direction restarts the app instead; nothing renders until it does.
 */
export function LocaleRoot({ children }: { children: React.ReactNode }) {
  const [locale, setLocale] = useState<Locale | null>(null);
  const [chosen, setChosen] = useState(false);

  useEffect(() => {
    void (async () => {
      const [l, c] = await Promise.all([resolveLocale(), hasChoice()]);
      if (await startLocale(l)) {
        setChosen(c);
        setLocale(l);
      }
    })();
  }, []);

  const choose = useCallback(async (l: Locale | null) => {
    const next = await chooseLocale(l);
    setChosen(l !== null);
    if (await startLocale(next)) setLocale(next);
  }, []);

  const value = useMemo(() => (locale ? { locale, chosen, choose } : null), [locale, chosen, choose]);
  if (!value) return null;
  return (
    <LocaleContext.Provider value={value}>
      <React.Fragment key={value.locale}>{children}</React.Fragment>
    </LocaleContext.Provider>
  );
}
