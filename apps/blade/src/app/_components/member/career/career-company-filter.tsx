"use client";

import { useEffect, useRef, useState } from "react";
import { keepPreviousData } from "@tanstack/react-query";
import { Check, ChevronDown } from "lucide-react";

import type { RouterOutputs } from "@forge/api";
import { JOB_BOARD } from "@forge/consts";
import { cn } from "@forge/ui";
import { Button } from "@forge/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@forge/ui/command";
import {
  Drawer,
  DrawerContent,
  DrawerTitle,
  DrawerTrigger,
} from "@forge/ui/drawer";
import { Popover, PopoverContent, PopoverTrigger } from "@forge/ui/popover";
import { useMediaQuery } from "@forge/ui/use-media-query";

import { api } from "~/trpc/react";
import { CompanyMark } from "./career-shared";

type Company = RouterOutputs["jobBoard"]["searchJobs"]["companies"][number];

/** Lets members pick several companies. It stays open until they are done. */
export function CareerCompanyFilter({
  id,
  onChange,
  selected,
  value,
}: {
  id: string;
  onChange: (companyKeys: string[]) => void;
  /** Names for the companies in the URL. */
  selected: readonly Company[];
  value: readonly string[];
}) {
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const [open, setOpen] = useState(false);
  // Companies picked here, so their names show before the page catches up.
  const [picked, setPicked] = useState<readonly Company[]>([]);
  const chosen = value.map(
    (key) =>
      [...selected, ...picked].find(
        (company) => company.companyKey === key,
      ) ?? {
        companyKey: key,
        companyLabel: key,
      },
  );

  function toggle(company: Company) {
    const { companyKey } = company;
    if (value.includes(companyKey)) {
      onChange(value.filter((key) => key !== companyKey));
      return;
    }
    setPicked((current) => [...current, company]);
    onChange([...value, companyKey]);
  }

  const [first] = chosen;
  const trigger = (
    <Button
      id={id}
      type="button"
      role="combobox"
      aria-expanded={open}
      aria-haspopup="listbox"
      variant="outline"
      className={cn(
        "min-h-11 w-full min-w-0 justify-between pr-3 font-normal",
        !first && "text-muted-foreground",
      )}
    >
      {first && chosen.length === 1 && (
        <CompanyMark
          name={first.companyLabel}
          // Wide screens fit five filters in a row, so the name needs the room.
          className="size-5 rounded text-xs lg:hidden"
        />
      )}
      <span className="mr-auto truncate">
        {first
          ? chosen.length > 1
            ? `${chosen.length} companies`
            : first.companyLabel
          : "Any company"}
      </span>
      <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
    </Button>
  );
  const list = (
    <CompanyList
      chosen={chosen}
      // On a phone, focusing the search box again would reopen the keyboard.
      keepTyping={isDesktop}
      onClear={() => onChange([])}
      onDone={() => setOpen(false)}
      onToggle={toggle}
    />
  );

  if (isDesktop) {
    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        <PopoverContent className="w-72 p-0" align="start">
          {list}
        </PopoverContent>
      </Popover>
    );
  }
  return (
    <Drawer open={open} onOpenChange={setOpen}>
      <DrawerTrigger asChild>{trigger}</DrawerTrigger>
      {/* The list gives way on short screens so the search box stays in view. */}
      <DrawerContent className="max-h-[90dvh]">
        <DrawerTitle className="sr-only">Companies</DrawerTitle>
        <div className="mt-4 flex min-h-0 flex-col border-t">{list}</div>
      </DrawerContent>
    </Drawer>
  );
}

const searchUnavailable = "Company search is unavailable.";

/** Mounted while the box is open, so each opening starts from a fresh list. */
function CompanyList({
  chosen,
  keepTyping,
  onClear,
  onDone,
  onToggle,
}: {
  chosen: readonly Company[];
  keepTyping: boolean;
  onClear: () => void;
  onDone: () => void;
  onToggle: (company: Company) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [highlighted, setHighlighted] = useState("");
  const term = search.trim();
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(term), 180);
    return () => window.clearTimeout(timer);
  }, [term]);
  const results = api.jobBoard.searchCompanies.useInfiniteQuery(
    { query },
    {
      getNextPageParam: (page) => page.nextCursor,
      placeholderData: keepPreviousData,
    },
  );
  const waiting = query !== term || results.isPlaceholderData;

  // Chosen companies lead the list. Ticking a row leaves it where it is, but
  // one found by searching joins the top, or it would vanish with the search.
  const [pinned, setPinned] = useState(chosen);
  const pinnedKeys = new Set(pinned.map((company) => company.companyKey));
  let companies: readonly Company[] =
    results.data?.pages.flatMap((page) => page.companies) ?? [];
  if (!term) {
    companies = [
      ...pinned,
      ...companies.filter((company) => !pinnedKeys.has(company.companyKey)),
    ];
  } else if (waiting) {
    // Older results stay up while new ones load, without the ones that no
    // longer match, so Enter can't pick the wrong company.
    const text = term.toLowerCase();
    companies = companies.filter((company) =>
      `${company.companyLabel}\n${company.companyKey}`
        .toLowerCase()
        .includes(text),
    );
  }
  const active = companies.some((company) => company.companyKey === highlighted)
    ? highlighted
    : (companies[0]?.companyKey ?? "");
  const chosenKeys = new Set(chosen.map((company) => company.companyKey));
  const full = chosenKeys.size >= JOB_BOARD.JOB_SEARCH_MAX_COMPANIES;

  function pick(company: Company) {
    onToggle(company);
    if (term) {
      if (!pinnedKeys.has(company.companyKey)) setPinned([company, ...pinned]);
      setSearch("");
      setQuery("");
    }
    if (keepTyping) input.current?.focus();
  }

  let emptyMessage = "No companies with open jobs match.";
  if (results.isError) emptyMessage = searchUnavailable;
  else if (waiting || results.isPending) emptyMessage = "Searching…";

  return (
    <div className="flex min-h-0 flex-col">
      <Command
        className="h-auto min-h-0"
        shouldFilter={false}
        value={active}
        onValueChange={setHighlighted}
      >
        <CommandInput
          ref={input}
          className="min-w-0 text-base md:text-sm"
          placeholder="Search companies"
          maxLength={JOB_BOARD.JOB_SEARCH_MAX_QUERY_LENGTH}
          value={search}
          onValueChange={(next) => {
            setSearch(next);
            setHighlighted("");
          }}
        />
        <CommandList
          aria-multiselectable="true"
          onScroll={({ currentTarget: list }) => {
            const left = list.scrollHeight - list.scrollTop - list.clientHeight;
            if (left < 200 && results.hasNextPage && !results.isFetching) {
              void results.fetchNextPage();
            }
          }}
        >
          <CommandEmpty>{emptyMessage}</CommandEmpty>
          <CommandGroup>
            {companies.map((company) => {
              const checked = chosenKeys.has(company.companyKey);
              return (
                <CommandItem
                  key={company.companyKey}
                  aria-checked={checked}
                  className="pointer-coarse:min-h-11 min-h-9 gap-2.5"
                  disabled={full && !checked}
                  value={company.companyKey}
                  onSelect={() => pick(company)}
                >
                  <CompanyMark
                    name={company.companyLabel}
                    className="size-6 rounded-md text-xs"
                  />
                  <span className="min-w-0 flex-1 break-words">
                    {company.companyLabel}
                  </span>
                  <span
                    className={cn(
                      "grid size-4 shrink-0 place-items-center rounded-sm border border-muted-foreground/60",
                      checked &&
                        "border-primary bg-primary text-primary-foreground",
                    )}
                    aria-hidden="true"
                  >
                    {checked && <Check className="!size-3" />}
                  </span>
                </CommandItem>
              );
            })}
          </CommandGroup>
          {results.isFetchingNextPage && (
            <p className="py-2 text-center text-sm text-muted-foreground">
              Loading more…
            </p>
          )}
        </CommandList>
      </Command>
      {results.isError && companies.length > 0 && (
        <p
          role="alert"
          className="border-t px-3 py-2 text-sm text-muted-foreground"
        >
          {searchUnavailable}
        </p>
      )}
      {full && (
        <p className="border-t px-3 py-2 text-sm text-muted-foreground">
          You can pick up to {JOB_BOARD.JOB_SEARCH_MAX_COMPANIES} companies.
        </p>
      )}
      {/* Inside Command, Enter on these would pick the highlighted company. */}
      <div className="flex items-center justify-between gap-2 border-t p-2">
        <Button
          type="button"
          variant="ghost"
          className="pointer-coarse:min-h-11 h-9 px-3"
          disabled={chosen.length === 0}
          onClick={() => {
            onClear();
            if (keepTyping) input.current?.focus();
          }}
        >
          Clear
        </Button>
        <Button
          type="button"
          className="pointer-coarse:min-h-11 h-9 px-4"
          onClick={onDone}
        >
          Done
        </Button>
      </div>
    </div>
  );
}
