import type { SQL } from "@forge/db";
import type { JobSearchInput } from "@forge/validators";
import { JOB_BOARD } from "@forge/consts";
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gte,
  ilike,
  inArray,
  or,
  sql,
} from "@forge/db";
import { db } from "@forge/db/client";
import {
  Job,
  JobLocation,
  JobObservation,
  JobSource,
} from "@forge/db/schemas/job-board";
import { normalizeCompanyName } from "@forge/validators";

import { getUsCity } from "../career/us-cities";

const DAY_MS = 24 * 60 * 60 * 1000;

/** `%` and `_` are typed by members as text, not as wildcards. */
export function containsPattern(text: string) {
  return `%${text.replace(/[\\%_]/g, "\\$&")}%`;
}

/** Part of a company name, as a member would type it. */
export function companyNameCondition(text: string) {
  const pattern = containsPattern(text);
  return or(ilike(Job.companyLabel, pattern), ilike(Job.companyKey, pattern));
}

function locationCondition(input: JobSearchInput): SQL | undefined {
  // Location filters widen each other: a member who picks Orlando and U.S.
  // remote wants jobs in either, not jobs that are somehow both.
  const matches: SQL[] = [];
  if (input.cityKey) matches.push(eq(JobLocation.cityKey, input.cityKey));
  if (input.state) matches.push(eq(JobLocation.state, input.state));
  if (input.remoteUs) matches.push(eq(JobLocation.kind, "remote_us"));
  if (matches.length === 0) return undefined;

  return exists(
    db
      .select({ id: JobLocation.id })
      .from(JobLocation)
      .where(and(eq(JobLocation.jobId, Job.id), or(...matches))),
  );
}

export function jobSearchConditions(
  input: JobSearchInput,
  now = new Date(),
): SQL | undefined {
  const conditions: (SQL | undefined)[] = [locationCondition(input)];

  if (!input.includeInactive) conditions.push(eq(Job.active, true));
  if (input.track) conditions.push(eq(Job.track, input.track));
  if (input.category) conditions.push(eq(Job.category, input.category));
  if (input.company?.length) {
    conditions.push(inArray(Job.companyKey, input.company));
  }
  if (input.postedWithin) {
    // A job with no source posted date fails this comparison and drops out.
    const days = JOB_BOARD.JOB_POSTED_WITHIN_DAYS[input.postedWithin];
    conditions.push(gte(Job.postedAt, new Date(now.getTime() - days * DAY_MS)));
  }
  if (input.query) {
    const pattern = containsPattern(input.query);
    conditions.push(
      or(ilike(Job.title, pattern), ilike(Job.companyLabel, pattern)),
    );
  }

  return and(...conditions);
}

// Every ordering ends on the primary key so pages never repeat or skip a job
// when two rows tie on the visible sort column.
export function jobSearchOrder(sort: JOB_BOARD.JobSort): SQL[] {
  switch (sort) {
    case "company":
      return [asc(Job.companyKey), asc(Job.title), asc(Job.id)];
    case "recently_posted":
      return [
        sql`${Job.postedAt} DESC NULLS LAST`,
        desc(Job.firstSeenAt),
        asc(Job.id),
      ];
    case "newest":
      return [desc(Job.firstSeenAt), asc(Job.id)];
  }
}

// Sources spell a company differently, so use the name on its newest job, as
// the company page does.
const newestCompanyLabel = sql<string>`(array_agg(${Job.companyLabel} ORDER BY ${Job.firstSeenAt} DESC, ${Job.id}))[1]`;

/**
 * One page of companies with open jobs, A to Z. A search puts the closest names
 * first.
 */
export async function searchJobCompanies(text: string, cursor: number) {
  const key = normalizeCompanyName(text);
  const pageSize = JOB_BOARD.JOB_COMPANY_PAGE_SIZE;
  const rows = await db
    .select({ companyKey: Job.companyKey, companyLabel: newestCompanyLabel })
    .from(Job)
    .where(
      and(eq(Job.active, true), text ? companyNameCondition(text) : undefined),
    )
    .groupBy(Job.companyKey)
    .orderBy(
      sql`CASE WHEN ${Job.companyKey} = ${key} THEN 0 WHEN starts_with(${Job.companyKey}, ${key}) THEN 1 ELSE 2 END`,
      asc(Job.companyKey),
    )
    .offset(cursor)
    // One extra row says whether there is another page.
    .limit(pageSize + 1);
  return {
    companies: rows.slice(0, pageSize),
    nextCursor: rows.length > pageSize ? cursor + pageSize : null,
  };
}

/** Names for company keys, including companies whose jobs have all closed. */
export async function listCompanyLabels(companyKeys: readonly string[]) {
  if (companyKeys.length === 0) return [];
  const rows = await db
    .select({ companyKey: Job.companyKey, companyLabel: newestCompanyLabel })
    .from(Job)
    .where(inArray(Job.companyKey, [...companyKeys]))
    .groupBy(Job.companyKey);
  const labels = new Map(rows.map((row) => [row.companyKey, row.companyLabel]));
  return companyKeys.map((companyKey) => ({
    companyKey,
    companyLabel: labels.get(companyKey) ?? companyKey,
  }));
}

/** What members may see of a listing. Delivery and identity state stay out. */
export const jobSummaryColumns = {
  active: Job.active,
  applyUrl: Job.applyUrl,
  category: Job.category,
  companyId: Job.companyId,
  companyKey: Job.companyKey,
  companyLabel: Job.companyLabel,
  compensation: Job.compensation,
  firstSeenAt: Job.firstSeenAt,
  id: Job.id,
  inactiveAt: Job.inactiveAt,
  postedAt: Job.postedAt,
  title: Job.title,
  track: Job.track,
  workArrangement: Job.workArrangement,
} as const;

export async function listJobLocations(jobIds: readonly string[]) {
  const byJob = new Map<string, JobLocationView[]>();
  if (jobIds.length === 0) return byJob;

  const rows = await db
    .select({
      cityKey: JobLocation.cityKey,
      jobId: JobLocation.jobId,
      kind: JobLocation.kind,
      sourceText: JobLocation.sourceText,
      state: JobLocation.state,
    })
    .from(JobLocation)
    .where(inArray(JobLocation.jobId, [...jobIds]))
    .orderBy(asc(JobLocation.sourceText), asc(JobLocation.id));

  for (const { jobId, ...location } of rows) {
    const locations = byJob.get(jobId) ?? [];
    locations.push({
      ...location,
      cityName: location.cityKey
        ? (getUsCity(location.cityKey)?.name ?? null)
        : null,
    });
    byJob.set(jobId, locations);
  }
  return byJob;
}

export interface JobLocationView {
  cityKey: string | null;
  cityName: string | null;
  kind: JOB_BOARD.JobLocationKind;
  sourceText: string;
  state: string | null;
}

/** Where a listing was found, so members can judge and follow the source. */
export async function listJobSources(jobId: string) {
  return await db
    .select({
      label: JobSource.label,
      provider: JobSource.provider,
      sourceUrl: JobObservation.sourceUrl,
    })
    .from(JobObservation)
    .innerJoin(JobSource, eq(JobSource.id, JobObservation.sourceId))
    .where(eq(JobObservation.jobId, jobId))
    .orderBy(asc(JobSource.label), asc(JobObservation.id));
}
