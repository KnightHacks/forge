import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TRPCError } from "@trpc/server";
import { ArrowLeft } from "lucide-react";

import { JOB_BOARD } from "@forge/consts";
import { cn } from "@forge/ui";
import {
  companyViewInputSchema,
  jobIdInputSchema,
  MEMBER_SIGNUP_FORM_SLUG,
} from "@forge/validators";

import { CareerApplications } from "~/app/_components/member/career/career-applications";
import { CareerCompanies } from "~/app/_components/member/career/career-companies";
import { CareerCompany } from "~/app/_components/member/career/career-company";
import { CareerExplore } from "~/app/_components/member/career/career-explore";
import { CareerJob } from "~/app/_components/member/career/career-job";
import { CareerPeople } from "~/app/_components/member/career/career-people";
import { CareerPingPreferences } from "~/app/_components/member/career/career-ping-preferences";
import { CareerUnavailable } from "~/app/_components/member/career/career-shared";
import {
  companiesHref,
  exploreHref,
  exploreSearchInput,
  getCompanyFilters,
  getExploreFilters,
  getPeopleFilters,
} from "~/app/_components/member/career/params";
import { AuthenticatedShell } from "~/app/_components/shared/authenticated-shell";
import { RouteTransitionLink } from "~/app/_components/shared/route-transition-link";
import { getAdminNavigationAccess } from "~/lib/admin-access";
import { auth } from "~/server/auth";
import { api } from "~/trpc/server";

export const metadata: Metadata = {
  title: "Blade | Career",
  description:
    "Explore jobs, track applications, and find Knight Hacks members in the same process.",
};

// Phones only have room for `short`. Screen readers still get the full name.
const tabs = [
  {
    after: "",
    before: "Explore ",
    href: "/member/career",
    id: "explore",
    short: "Jobs",
  },
  {
    after: "",
    before: "Explore ",
    href: "/member/career?tab=companies",
    id: "companies",
    short: "Companies",
  },
  {
    after: "",
    before: "My ",
    href: "/member/career?tab=applications",
    id: "applications",
    short: "Applications",
  },
  {
    after: " in Process",
    before: "",
    href: "/member/career?tab=people",
    id: "people",
    short: "People",
  },
] as const;

type SearchParams = Record<string, string | string[] | undefined>;

function opensDetail(params: SearchParams) {
  return params.job !== undefined || params.companyView !== undefined;
}

/** A listing can be gone by the time an old link to it is opened. */
async function ifFound<T>(result: Promise<T>) {
  try {
    return await result;
  } catch (error) {
    if (error instanceof TRPCError && error.code === "NOT_FOUND") return null;
    throw error;
  }
}

/** A job or company opened from either Explore tab. */
async function OpenedDetail({
  getHref,
  list,
  params,
}: {
  getHref: (view: { companyKey?: string; jobId?: string }) => string;
  list: "companies" | "jobs";
  params: SearchParams;
}) {
  const back = { href: getHref({}), label: `Back to ${list}` };

  if (params.job !== undefined) {
    const input = jobIdInputSchema.safeParse({ jobId: params.job }).data;
    const result = input && (await ifFound(api.jobBoard.getJob(input)));
    if (!result) {
      return (
        <CareerUnavailable
          back={back}
          message="This job is no longer available."
        />
      );
    }
    const companyHref = getHref({ companyKey: result.job.companyKey });
    return (
      <CareerJob
        // The company list leads to jobs only through a company.
        back={
          list === "companies"
            ? { href: companyHref, label: "Back to company" }
            : back
        }
        companyHref={companyHref}
        result={result}
      />
    );
  }

  const input = companyViewInputSchema.safeParse({
    company: params.companyView,
  }).data;
  const result = input && (await ifFound(api.jobBoard.getCompany(input)));
  if (!result) {
    return (
      <CareerUnavailable
        back={back}
        message="No jobs are listed for this company."
      />
    );
  }
  return (
    <CareerCompany
      back={back}
      getJobHref={(jobId) => getHref({ jobId })}
      result={result}
    />
  );
}

async function ExploreTab({ params }: { params: SearchParams }) {
  const filters = getExploreFilters(params);
  if (opensDetail(params)) {
    return (
      <OpenedDetail
        getHref={(view) => exploreHref(filters, view)}
        list="jobs"
        params={params}
      />
    );
  }

  const input = exploreSearchInput(filters);
  const result = await api.jobBoard.searchJobs(input);
  if (input.cityKey && !result.cityLabel) {
    redirect(exploreHref({ ...filters, location: undefined }));
  }
  return <CareerExplore filters={filters} result={result} />;
}

async function CompaniesTab({ params }: { params: SearchParams }) {
  const filters = getCompanyFilters(params);
  if (opensDetail(params)) {
    return (
      <OpenedDetail
        getHref={(view) => companiesHref(filters, view)}
        list="companies"
        params={params}
      />
    );
  }

  const result = await api.jobBoard.listCompanies({
    ...filters,
    limit: JOB_BOARD.COMPANY_LIST_PAGE_SIZE,
  });
  return <CareerCompanies filters={filters} result={result} />;
}

export default async function MemberCareerPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await auth();
  if (!session) redirect("/");

  const [member, permissions, params] = await Promise.all([
    api.member.getMember(),
    api.roles.getPermissions(),
    searchParams,
  ]);
  if (!member) redirect(`/form/${MEMBER_SIGNUP_FORM_SLUG}`);

  // My Applications used to be the default, so old links to it name no tab.
  if (params.tab === undefined && typeof params.selected === "string") {
    const query = new URLSearchParams({
      tab: "applications",
      selected: params.selected,
    });
    redirect(`/member/career?${query}`);
  }

  const tab = tabs.find(({ id }) => id === params.tab)?.id ?? "explore";
  // An opened job or company stands alone. It links back to the list itself.
  const detail =
    (tab === "explore" || tab === "companies") && opensDetail(params);
  const filters = getPeopleFilters(params);
  const applications =
    tab === "applications" ? await api.jobBoard.listMyApplications() : null;
  const people =
    tab === "people" ? await api.jobBoard.listPeopleInProcess(filters) : null;

  return (
    <AuthenticatedShell
      adminNavigation={getAdminNavigationAccess(permissions)}
      sectionLabel="Career"
      session={session}
    >
      <main
        className={cn(
          "container space-y-4 py-3 sm:py-6",
          detail ? "max-w-3xl" : "max-w-4xl",
        )}
      >
        {/* Wide screens get two rows, the page links above the title and tabs.
            Phones have no room beside either link, so the tabs drop below. */}
        {detail ? (
          <h1 className="sr-only">Career</h1>
        ) : (
          <header className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:grid sm:grid-cols-[minmax(0,1fr)_auto]">
            {/* Links take their parent's color (globals.css), so it is set around them. */}
            <div className="w-full text-muted-foreground hover:text-foreground sm:w-auto sm:justify-self-start">
              <RouteTransitionLink
                href="/member/dashboard"
                className="inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium outline-offset-2"
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                Member dashboard
              </RouteTransitionLink>
            </div>
            <h1 className="mr-auto text-3xl font-semibold sm:row-start-2">
              Career
            </h1>
            <div className="sm:col-start-2 sm:row-start-1 sm:justify-self-end">
              <CareerPingPreferences />
            </div>
            <nav
              aria-label="Career views"
              className="col-span-2 grid w-full grid-cols-[repeat(4,auto)] gap-1 sm:flex sm:w-auto sm:gap-6 sm:justify-self-start lg:col-span-1 lg:col-start-2 lg:row-start-2"
            >
              {tabs.map(({ after, before, href, id, short }) => (
                <RouteTransitionLink
                  key={id}
                  href={href}
                  aria-current={id === tab ? "page" : undefined}
                  className={cn(
                    "group flex min-h-11 min-w-11 items-center justify-center rounded-sm border-b-2 text-center text-sm font-medium leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    id === tab ? "border-primary" : "border-transparent",
                  )}
                >
                  <span
                    className={
                      id === tab
                        ? undefined
                        : "text-muted-foreground group-hover:text-foreground"
                    }
                  >
                    <span className="sr-only sm:not-sr-only">{before}</span>
                    {short}
                    <span className="sr-only sm:not-sr-only">{after}</span>
                  </span>
                </RouteTransitionLink>
              ))}
            </nav>
          </header>
        )}
        {tab === "explore" && <ExploreTab params={params} />}
        {tab === "companies" && <CompaniesTab params={params} />}
        {applications && <CareerApplications applications={applications} />}
        {people && <CareerPeople filters={filters} result={people} />}
      </main>
    </AuthenticatedShell>
  );
}
