import type { RouterOutputs } from "@forge/api";

import type { CompanyFilters } from "./params";
import { RouteTransitionLink } from "~/app/_components/shared/route-transition-link";
import { CareerComingSoon } from "./career-coming-soon";
import { CareerCompanySearch } from "./career-company-search";
import { CareerPagination, CompanyMark } from "./career-shared";
import { companiesHref } from "./params";

type CompaniesResult = RouterOutputs["jobBoard"]["listCompanies"];

export function CareerCompanies({
  filters,
  result: { companies, limit, page, total },
}: {
  filters: CompanyFilters;
  result: CompaniesResult;
}) {
  if (total === 0 && !filters.query) {
    return (
      <CareerComingSoon title="Companies are on the way" twoColumns>
        We&apos;re still setting up the job feed. Once jobs come in, you can
        browse the companies hiring here. Check back later.
      </CareerComingSoon>
    );
  }

  return (
    <section aria-labelledby="companies-heading">
      <h2 id="companies-heading" className="sr-only">
        Explore Companies
      </h2>
      <CareerCompanySearch filters={filters} total={total} />
      {companies.length === 0 ? (
        <p className="rounded-lg border border-border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
          {total > 0
            ? "No companies on this page."
            : "No companies with open jobs match this search."}
        </p>
      ) : (
        <ul className="grid gap-2.5 sm:grid-cols-2">
          {companies.map((company) => (
            <CompanyTile
              key={company.companyKey}
              company={company}
              href={companiesHref(filters, { companyKey: company.companyKey })}
            />
          ))}
        </ul>
      )}
      <CareerPagination
        label="Explore Companies pages"
        page={page}
        pages={Math.max(1, Math.ceil(total / limit))}
        getHref={(next) => companiesHref({ ...filters, page: next })}
      />
    </section>
  );
}

function CompanyTile({
  company: { companyLabel, membersInterviewed, openJobs },
  href,
}: {
  company: CompaniesResult["companies"][number];
  href: string;
}) {
  return (
    <li className="relative flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 transition-colors hover:border-primary/60">
      <CompanyMark name={companyLabel} />
      <div className="min-w-0 flex-1">
        {/* The name's link covers the tile. */}
        <RouteTransitionLink
          href={href}
          className="block break-words font-semibold leading-5 after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
        >
          {companyLabel}
        </RouteTransitionLink>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {openJobs} open {openJobs === 1 ? "job" : "jobs"}
          {membersInterviewed > 0 && (
            <span className="text-foreground">
              {" · "}
              {membersInterviewed}{" "}
              {membersInterviewed === 1 ? "member" : "members"} interviewed
            </span>
          )}
        </p>
      </div>
    </li>
  );
}
