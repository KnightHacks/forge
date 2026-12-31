import { logger } from "@forge/utils";
import { getDiscordConfigId } from "@forge/utils/discord-config";

import { createJobSourceHttp } from "../career-sources/http";
import { pollCareerSources } from "../career-sources/polling";
import {
  createJobSources,
  RETIRED_JOB_SOURCES,
} from "../career-sources/registry";
import { CronBuilder } from "../structs/CronBuilder";

const workdayState = { resumeAt: 0 };

export const careerSourcePolling = new CronBuilder({
  color: 3,
  name: "career-sources/polling",
}).addCron("*/15 * * * *", async () => {
  const destinations = {
    internship: await getDiscordConfigId("career_internship_channel"),
    new_grad: await getDiscordConfigId("career_new_grad_channel"),
  };
  const result = await pollCareerSources({
    adapters: createJobSources(),
    retiredSources: RETIRED_JOB_SOURCES,
    destinations,
    http: createJobSourceHttp(),
    workdayState,
  });
  for (const source of result.skippedRowsBySource) {
    logger.info(`Career source row skips: ${JSON.stringify(source)}`);
  }
  if (result.workdayResumeAt) {
    logger.warn(
      `Career Workday polling paused until ${result.workdayResumeAt}.`,
    );
  }
  logger.info(
    `claimed=${result.claimed} succeeded=${result.succeeded} failed=${result.failed} skipped=${result.skipped} expired=${result.expired} failures=${result.failures.map(({ sourceId }) => sourceId).join(",") || "none"}`,
  );
});
