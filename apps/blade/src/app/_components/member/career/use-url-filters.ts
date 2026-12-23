"use client";

import { useEffect, useRef, useState } from "react";

import { useNavigationRouter } from "~/app/_components/shared/route-transition-link";

const TYPING_DELAY_MS = 250;

/** Filter controls that apply themselves to the URL, after a pause for typing. */
export function useUrlFilters<
  Filters extends { page: number; query?: string | undefined },
>(filters: Filters, getHref: (filters: Filters) => string) {
  const router = useNavigationRouter();

  // The controls run ahead of the URL, so a second change made while the first
  // is loading builds on it. When something else changes the URL (Clear
  // filters, the tab link), the controls follow the URL instead.
  const urlHref = getHref(filters);
  const [draft, setDraft] = useState(filters);
  const [seenHref, setSeenHref] = useState(urlHref);
  const [requestedHref, setRequestedHref] = useState(urlHref);
  if (seenHref !== urlHref) {
    setSeenHref(urlHref);
    if (requestedHref !== urlHref) {
      setRequestedHref(urlHref);
      setDraft(filters);
    }
  }

  const timer = useRef<number>(undefined);
  useEffect(() => {
    // A slow navigation can leave this form mounted past the typing delay.
    function cancelSearch() {
      window.clearTimeout(timer.current);
    }
    function onLinkClick(event: MouseEvent) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return;
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>(
        "a[href]:not([target])",
      );
      // A link to this same page leaves the form up, so its search still runs.
      if (link && link.href !== window.location.href) cancelSearch();
    }
    document.addEventListener("click", onLinkClick);
    window.addEventListener("popstate", cancelSearch);
    return () => {
      cancelSearch();
      document.removeEventListener("click", onLinkClick);
      window.removeEventListener("popstate", cancelSearch);
    };
  }, []);

  function apply(next: Filters) {
    window.clearTimeout(timer.current);
    const href = getHref(next);
    setRequestedHref(href);
    router.replace(href, { scroll: false });
  }

  function change(patch: Partial<Filters>) {
    const next = { ...draft, ...patch, page: 1 };
    setDraft(next);
    apply(next);
  }

  function changeQuery(query: string) {
    const next = { ...draft, query, page: 1 };
    setDraft(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => apply(next), TYPING_DELAY_MS);
  }

  return { applyNow: () => apply(draft), change, changeQuery, draft };
}
