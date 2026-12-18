import { JOB_BOARD } from "@forge/consts";
import { peopleInProcessInputSchema } from "@forge/validators";

export function getPeopleStage(value: unknown) {
  const stage = peopleInProcessInputSchema.shape.stage.safeParse(value).data;
  return stage === "saved" ? undefined : stage;
}

export function getPeopleFilters(
  params: Record<string, string | string[] | undefined>,
) {
  const page = typeof params.page === "string" ? Number(params.page) : 1;
  // A malformed field in an old link shouldn't clear the other filters.
  const fields = peopleInProcessInputSchema.shape;
  return {
    companyQuery:
      fields.companyQuery.safeParse(params.company).data || undefined,
    limit: JOB_BOARD.JOB_SEARCH_DEFAULT_LIMIT,
    page: Number.isSafeInteger(page) && page > 0 ? Math.min(page, 100_000) : 1,
    role: fields.role.safeParse(params.role).data,
    stage: getPeopleStage(params.stage),
  };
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
