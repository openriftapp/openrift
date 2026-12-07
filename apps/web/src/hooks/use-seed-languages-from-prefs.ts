import { useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import { useDisplayStore } from "@/stores/display-store";

const NO_LANGUAGES: readonly string[] = [];

/**
 * `urlLanguages` is the URL's own param, before any shown default fills it in.
 * Waits on `prefsHydrated` so this doesn't fire before `usePreferencesSync` merges
 * the server response, seeding from stale localStorage/default values instead.
 */
export function useSeedLanguagesFromPrefs(urlLanguages?: readonly string[]) {
  const currentUrlLanguages = urlLanguages ?? NO_LANGUAGES;
  const preferredLanguages = useDisplayStore((s) => s.languages);
  const prefsHydrated = useDisplayStore((s) => s.prefsHydrated);
  const navigate = useNavigate();
  const router = useRouter();
  const seededRef = useRef(false);
  // Languages cleared after landing are the visitor's choice, not a missing default.
  const landedWithoutLanguagesRef = useRef(currentUrlLanguages.length === 0);

  useEffect(() => {
    if (seededRef.current || !prefsHydrated) {
      return;
    }
    seededRef.current = true;
    // `to: "."` resolves against a pending navigation, which would stamp the languages on the next page.
    if (router.latestLocation.pathname !== router.state.resolvedLocation?.pathname) {
      return;
    }
    if (
      landedWithoutLanguagesRef.current &&
      currentUrlLanguages.length === 0 &&
      preferredLanguages.length > 0
    ) {
      void navigate({
        to: ".",
        search: (prev) => ({ ...prev, languages: preferredLanguages }),
        replace: true,
      });
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps, react/exhaustive-effect-dependencies -- one-shot on hydrate
  }, [prefsHydrated]);
}
