import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TRPCError } from "@trpc/server";
import { ArrowLeft } from "lucide-react";

import { cn } from "@forge/ui";
import {
  companyViewInputSchema,
  jobIdInputSchema,
  MEMBER_SIGNUP_FORM_SLUG,
} from "@forge/validators";

import { CareerApplications } from "~/app/_components/member/career/career-applications";
import { CareerCompany } from "~/app/_components/member/career/career-company";
import { CareerExplore } from "~/app/_components/member/career/career-explore";
import { CareerJob } from "~/app/_components/member/career/career-job";
import { CareerPeople } from "~/app/_components/member/career/career-people";
import { CareerPingPreferences } from "~/app/_components/member/career/career-ping-preferences";
import { CareerUnavailable } from "~/app/_components/member/career/career-shared";
import {
  exploreHref,
  exploreSearchInput,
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

const tabs = [
  { href: "/member/career", id: "explore", label: "Explore Jobs" },
  {
    href: "/member/career?tab=applications",
    id: "applications",
    label: "My Applications",
  },
  {
    href: "/member/career?tab=people",
    id: "people",
    label: "People in Process",
  },
] as const;

type SearchParams = Record<string, string | string[] | undefined>;

/** A listing can be gone by the time an old link to it is opened. */
async function ifFound<T>(result: Promise<T>) {
  try {
    return await result;
  } catch (error) {
    if (error instanceof TRPCError && error.code === "NOT_FOUND") return null;
    throw error;
  }
}

/** The job list, or the job or company opened from it. */
async function ExploreTab({ params }: { params: SearchParams }) {
  const filters = getExploreFilters(params);

  if (params.job !== undefined) {
    const input = jobIdInputSchema.safeParse({ jobId: params.job }).data;
    const result = input && (await ifFound(api.jobBoard.getJob(input)));
    if (result) return <CareerJob filters={filters} result={result} />;
    return (
      <CareerUnavailable
        backHref={exploreHref(filters)}
        message="This job is no longer available."
      />
    );
  }

  if (params.companyView !== undefined) {
    const company = params.companyView;
    const input = companyViewInputSchema.safeParse({ company }).data;
    const result = input && (await ifFound(api.jobBoard.getCompany(input)));
    if (result) return <CareerCompany filters={filters} result={result} />;
    return (
      <CareerUnavailable
        backHref={exploreHref(filters)}
        message="No jobs are listed for this company."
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
      <main className="container max-w-6xl space-y-4 py-3 sm:py-6">
        <header>
          <RouteTransitionLink
            href="/member/dashboard"
            className="inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium text-muted-foreground outline-offset-2 hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Member dashboard
          </RouteTransitionLink>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-3xl font-semibold sm:text-4xl">Career</h1>
            <CareerPingPreferences />
          </div>
        </header>
        <nav
          aria-label="Career views"
          className="grid grid-cols-[1fr_min-content_1fr] gap-1 rounded-lg border border-border bg-muted p-1 sm:inline-grid sm:grid-cols-3"
        >
          {tabs.map(({ id, href, label }) => (
            <RouteTransitionLink
              key={id}
              href={href}
              aria-current={id === tab ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center justify-center rounded-md border px-1 text-center text-sm font-medium leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-4",
                id === tab
                  ? "border-primary/60 bg-card text-foreground"
                  : "border-transparent text-muted-foreground hover:bg-background/60 hover:text-foreground",
              )}
            >
              {label}
            </RouteTransitionLink>
          ))}
        </nav>
        {tab === "explore" && <ExploreTab params={params} />}
        {applications && <CareerApplications applications={applications} />}
        {people && <CareerPeople filters={filters} result={people} />}
      </main>
    </AuthenticatedShell>
  );
}
