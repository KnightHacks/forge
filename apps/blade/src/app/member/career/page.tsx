import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { cn } from "@forge/ui";
import { MEMBER_SIGNUP_FORM_SLUG } from "@forge/validators";

import { CareerApplications } from "~/app/_components/member/career/career-applications";
import { CareerPeople } from "~/app/_components/member/career/career-people";
import { CareerPingPreferences } from "~/app/_components/member/career/career-ping-preferences";
import { getPeopleFilters } from "~/app/_components/member/career/params";
import { AuthenticatedShell } from "~/app/_components/shared/authenticated-shell";
import { RouteTransitionLink } from "~/app/_components/shared/route-transition-link";
import { getAdminNavigationAccess } from "~/lib/admin-access";
import { auth } from "~/server/auth";
import { api } from "~/trpc/server";

export const metadata: Metadata = {
  title: "Blade | Career",
  description:
    "Track job applications and find Knight Hacks members in the same process.",
};

const tabs = [
  { href: "/member/career", id: "applications", label: "My Applications" },
  {
    href: "/member/career?tab=people",
    id: "people",
    label: "People in Process",
  },
] as const;

export default async function MemberCareerPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await auth();
  if (!session) redirect("/");

  const [member, permissions, params] = await Promise.all([
    api.member.getMember(),
    api.roles.getPermissions(),
    searchParams,
  ]);
  if (!member) redirect(`/form/${MEMBER_SIGNUP_FORM_SLUG}`);

  const tab = params.tab === "people" ? "people" : "applications";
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
          className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-muted p-1 sm:inline-grid"
        >
          {tabs.map(({ id, href, label }) => (
            <RouteTransitionLink
              key={id}
              href={href}
              aria-current={id === tab ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center justify-center rounded-md border px-2 text-center text-sm font-medium leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-4",
                id === tab
                  ? "border-primary/60 bg-card text-foreground"
                  : "border-transparent text-muted-foreground hover:bg-background/60 hover:text-foreground",
              )}
            >
              {label}
            </RouteTransitionLink>
          ))}
        </nav>
        {applications && <CareerApplications applications={applications} />}
        {people && <CareerPeople filters={filters} result={people} />}
      </main>
    </AuthenticatedShell>
  );
}
