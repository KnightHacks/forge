import { JOB_BOARD } from "@forge/consts";
import { peopleInProcessInputSchema } from "@forge/validators";

export function getPeopleFilters(
  params: Record<string, string | string[] | undefined>,
) {
  const page = typeof params.page === "string" ? Number(params.page) : 1;
  const parsed = peopleInProcessInputSchema.safeParse({
    companyQuery:
      typeof params.company === "string"
        ? params.company || undefined
        : undefined,
    limit: JOB_BOARD.JOB_SEARCH_DEFAULT_LIMIT,
    page: Number.isSafeInteger(page) && page > 0 ? Math.min(page, 100_000) : 1,
    role: typeof params.role === "string" ? params.role : undefined,
    stage:
      typeof params.stage === "string" ? params.stage || undefined : undefined,
  });

  return parsed.success ? parsed.data : peopleInProcessInputSchema.parse({});
}

export function peopleHref({
  companyQuery,
  role,
  stage,
  page,
}: ReturnType<typeof getPeopleFilters>) {
  const params = new URLSearchParams({ tab: "people" });
  if (companyQuery) params.set("company", companyQuery);
  if (role) params.set("role", role);
  if (stage) params.set("stage", stage);
  if (page > 1) params.set("page", String(page));
  return `/member/career?${params}`;
}
