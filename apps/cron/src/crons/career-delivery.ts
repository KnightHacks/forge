import {
  runJobDeliveryCycle,
  runJobDigestCycle,
} from "@forge/api/job-board.server";
import { logger } from "@forge/utils";

import { CronBuilder } from "../structs/CronBuilder";

export const careerDelivery = new CronBuilder({
  color: 6,
  name: "career-delivery",
}).addCron("* * * * *", async () => {
  // Independent, so a failing digest never holds back job posts (or the reverse).
  const [posts, digests] = await Promise.allSettled([
    runJobDeliveryCycle(),
    runJobDigestCycle(),
  ]);
  for (const [label, result] of [
    ["posts", posts],
    ["digests", digests],
  ] as const) {
    if (result.status === "fulfilled") {
      logger.info(`${label}=${JSON.stringify(result.value)}`);
    } else {
      logger.error(`Career ${label} cycle failed`, result.reason);
    }
  }
});
