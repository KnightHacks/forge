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
  // An opened job or company stands alone. It links back to the list itself.
  const detail =
    tab === "explore" &&
    (params.job !== undefined || params.companyView !== undefined);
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
              className="col-span-2 grid w-full grid-cols-[1fr_min-content_1fr] gap-1 sm:flex sm:w-auto sm:gap-6 sm:justify-self-start lg:col-span-1 lg:col-start-2 lg:row-start-2"
            >
              {tabs.map(({ id, href, label }) => (
                <RouteTransitionLink
                  key={id}
                  href={href}
                  aria-current={id === tab ? "page" : undefined}
                  className={cn(
                    "group flex min-h-11 items-center justify-center rounded-sm border-b-2 px-1 text-center text-sm font-medium leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-0",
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
                    {label}
                  </span>
                </RouteTransitionLink>
              ))}
            </nav>
          </header>
        )}
        {tab === "explore" && <ExploreTab params={params} />}
        {applications && <CareerApplications applications={applications} />}
        {people && <CareerPeople filters={filters} result={people} />}
      </main>
    </AuthenticatedShell>
  );
}
