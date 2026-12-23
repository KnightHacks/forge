import { JOB_BOARD } from "@forge/consts";
import {
  companyKeySchema,
  companyListInputSchema,
  jobSearchInputSchema,
  peopleInProcessInputSchema,
} from "@forge/validators";

type SearchParams = Record<string, string | string[] | undefined>;

function getPage(value: SearchParams[string]) {
  const page = typeof value === "string" ? Number(value) : 1;
  return Number.isSafeInteger(page) && page > 0 ? Math.min(page, 100_000) : 1;
}

export const REMOTE_US_LOCATION = "remote";

function isUsState(value: string) {
  return Object.hasOwn(JOB_BOARD.US_STATE_NAMES, value);
}

/** One location from the URL: `remote`, a state code, or a city key. */
function getExploreLocation(value: SearchParams[string]) {
  if (value === REMOTE_US_LOCATION) return value;
  const { cityKey, state } = jobSearchInputSchema.shape;
  const code = state.safeParse(value).data;
  if (code && isUsState(code)) return code;
  return cityKey.safeParse(value).data;
}

/** Company keys from a repeated `company` param, without any malformed ones. */
function getExploreCompanies(value: SearchParams[string]) {
  const keys = [value ?? []]
    .flat()
    .flatMap((key) => companyKeySchema.safeParse(key).data ?? []);
  return [...new Set(keys)].slice(0, JOB_BOARD.JOB_SEARCH_MAX_COMPANIES);
}

export function getExploreFilters(params: SearchParams) {
  // A malformed field in an old link shouldn't clear the other filters.
  const fields = jobSearchInputSchema.shape;
  return {
    category: fields.category.safeParse(params.category).data,
    companies: getExploreCompanies(params.company),
    location: getExploreLocation(params.location),
    page: getPage(params.page),
    postedWithin: fields.postedWithin.safeParse(params.posted).data,
    query: fields.query.safeParse(params.q).data || undefined,
    sort: fields.sort.safeParse(params.sort).data ?? "newest",
    track: fields.track.safeParse(params.type).data,
  };
}

export type ExploreFilters = ReturnType<typeof getExploreFilters>;

export function exploreSearchInput({
  companies,
  location,
  ...filters
}: ExploreFilters) {
  const remoteUs = location === REMOTE_US_LOCATION;
  const state = location && isUsState(location) ? location : undefined;
  return {
    ...filters,
    cityKey: remoteUs || state ? undefined : location,
    company: companies,
    includeInactive: false,
    limit: JOB_BOARD.JOB_SEARCH_DEFAULT_LIMIT,
    remoteUs,
    state,
  };
}

/** Job and company links carry the filters, so going back restores the list. */
export function exploreHref(
  filters: ExploreFilters,
  view: { companyKey?: string; jobId?: string } = {},
) {
  const params = new URLSearchParams();
  const query = filters.query?.trim();
  if (query) params.set("q", query);
  if (filters.track) params.set("type", filters.track);
  for (const company of filters.companies) params.append("company", company);
  if (filters.category) params.set("category", filters.category);
  if (filters.location) params.set("location", filters.location);
  if (filters.postedWithin) params.set("posted", filters.postedWithin);
  if (filters.sort !== "newest") params.set("sort", filters.sort);
  if (filters.page > 1) params.set("page", String(filters.page));
  if (view.companyKey) params.set("companyView", view.companyKey);
  if (view.jobId) params.set("job", view.jobId);
  const search = params.toString();
  return search ? `/member/career?${search}` : "/member/career";
}

export function getCompanyFilters(params: SearchParams) {
  const fields = companyListInputSchema.shape;
  return {
    page: getPage(params.page),
    query: fields.query.safeParse(params.q).data || undefined,
    sort: fields.sort.safeParse(params.sort).data ?? "name",
  };
}

export type CompanyFilters = ReturnType<typeof getCompanyFilters>;

/** Like `exploreHref`, but going back restores the company list. */
export function companiesHref(
  filters: CompanyFilters,
  view: { companyKey?: string; jobId?: string } = {},
) {
  const params = new URLSearchParams({ tab: "companies" });
  const query = filters.query?.trim();
  if (query) params.set("q", query);
  if (filters.sort !== "name") params.set("sort", filters.sort);
  if (filters.page > 1) params.set("page", String(filters.page));
  if (view.companyKey) params.set("companyView", view.companyKey);
  if (view.jobId) params.set("job", view.jobId);
  return `/member/career?${params}`;
}

export function getPeopleStage(value: unknown) {
  const stage = peopleInProcessInputSchema.shape.stage.safeParse(value).data;
  return stage === "saved" ? undefined : stage;
}

export function getPeopleFilters(params: SearchParams) {
  // A malformed field in an old link shouldn't clear the other filters.
  const fields = peopleInProcessInputSchema.shape;
  return {
    companyQuery:
      fields.companyQuery.safeParse(params.company).data || undefined,
    limit: JOB_BOARD.JOB_SEARCH_DEFAULT_LIMIT,
    page: getPage(params.page),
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
