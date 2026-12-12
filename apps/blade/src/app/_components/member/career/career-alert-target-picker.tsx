"use client";

import { useEffect, useId, useRef, useState } from "react";

import type { AlertPreferenceInput } from "@forge/validators";
import { JOB_BOARD } from "@forge/consts";
import { Button } from "@forge/ui/button";
import { Input } from "@forge/ui/input";
import { Label } from "@forge/ui/label";
import {
  companyTargetSchema,
  locationTargetSchema,
  normalizeCompanyName,
} from "@forge/validators";

import { api } from "~/trpc/react";

const DIRECTORY_QUERY_MAX_LENGTH = 80;

export interface AlertTargetChoice {
  label: string;
  target: AlertPreferenceInput["target"];
}

export function CareerAlertTargetPicker({
  kind,
  selected,
  onSelect,
  disabled,
}: {
  kind: JOB_BOARD.AlertTargetKind;
  selected: AlertTargetChoice | null;
  onSelect: (choice: AlertTargetChoice | null) => void;
  disabled: boolean;
}) {
  const id = useId();
  const searchInput = useRef<HTMLInputElement>(null);
  const changeButton = useRef<HTMLButtonElement>(null);
  const [search, setSearch] = useState("");
  const term = search.trim();
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(term), 180);
    return () => window.clearTimeout(timer);
  }, [term]);

  const company = kind === "company";
  const ready =
    !selected &&
    query === term &&
    term.length >= 2 &&
    term.length <= DIRECTORY_QUERY_MAX_LENGTH;
  const companies = api.career.searchCompanies.useQuery(
    { query, limit: 8 },
    { enabled: ready && company },
  );
  const cities = api.career.searchUsCities.useQuery(
    { query, limit: 8 },
    { enabled: ready && !company },
  );
  const lookup = company ? companies : cities;
  const choices: AlertTargetChoice[] = [];

  if (
    !selected &&
    !company &&
    (!term || "remote us".includes(term.toLowerCase()))
  ) {
    choices.push({ label: "Remote (U.S.)", target: { kind: "remote_us" } });
  }
  if (ready && company && companies.data) {
    choices.push(
      ...companies.data.map((item) => ({
        label: item.displayName,
        target: {
          kind: "option",
          value: normalizeCompanyName(item.displayName),
        } as const,
      })),
    );
  }
  if (ready && !company && cities.data) {
    choices.push(
      ...cities.data.map((city) => ({
        label: city.label,
        target: { kind: "option", value: city.key } as const,
      })),
    );
  }

  const schema = company ? companyTargetSchema : locationTargetSchema;
  const custom = schema.safeParse({ kind: "other", text: term });
  if (!selected && custom.success) {
    choices.push({ label: `Other: “${term}”`, target: custom.data });
  }

  if (selected) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-background/60 px-3 py-2">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">
            {company ? "Company" : "Location"}
          </p>
          <p className="break-words font-medium">{selected.label}</p>
        </div>
        <Button
          ref={changeButton}
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={disabled}
          onClick={() => {
            setSearch("");
            onSelect(null);
            requestAnimationFrame(() => searchInput.current?.focus());
          }}
        >
          Change
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>
        {company ? "Search companies" : "Search locations"}
      </Label>
      <Input
        id={id}
        ref={searchInput}
        className="min-h-11"
        autoComplete="off"
        disabled={disabled}
        maxLength={JOB_BOARD.MAX_ALERT_CUSTOM_VALUE_LENGTH}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={company ? "Company name" : "City or custom location"}
        value={search}
      />
      {term.length >= 2 &&
        term.length <= DIRECTORY_QUERY_MAX_LENGTH &&
        (!ready || lookup.isPending) && (
          <p role="status" className="text-sm text-muted-foreground">
            Searching…
          </p>
        )}
      {ready && lookup.isError && (
        <p role="status" className="text-sm text-muted-foreground">
          Search is unavailable. You can still choose Other.
        </p>
      )}
      {choices.length > 0 && (
        <ul
          aria-label="Alert target choices"
          className="max-h-48 divide-y divide-border overflow-y-auto rounded-md border border-border bg-background/60"
        >
          {choices.map((choice) => (
            <li key={choice.label}>
              <button
                type="button"
                disabled={disabled}
                className="min-h-11 w-full break-words px-3 py-2 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                onClick={() => {
                  onSelect(
                    choice.target.kind === "other"
                      ? { ...choice, label: choice.target.text }
                      : choice,
                  );
                  requestAnimationFrame(() => changeButton.current?.focus());
                }}
              >
                {choice.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
