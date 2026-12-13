import { eq } from "drizzle-orm";

import { db } from "@forge/db/client";
import { User } from "@forge/db/schemas/auth";
import { Member } from "@forge/db/schemas/knight-hacks";
import { logger } from "@forge/utils";
import * as discord from "@forge/utils/discord";
import { getDiscordConfigId } from "@forge/utils/discord-config";
import { discordSnowflakeSchema } from "@forge/validators";

import { CronBuilder } from "../structs/CronBuilder";

export interface AlumniRoleRow {
  alumniConfirmedAt: Date | null;
  discordUserId: string;
  gradDate: string;
}

/**
 * Group by Discord account, not by member row. `Member.userId` and
 * `User.discordUserId` are not unique, so one graduated row and one current row
 * for the same account would otherwise be granted and revoked in the same run.
 *
 * Identity is `User.discordUserId`, never `Member.discordUser`: the username is
 * a snapshot, and searching Discord for it can resolve to a different account
 * (a stored `Bri` resolves to `brianush1` first).
 */
export function planAlumniRoles(
  rows: readonly AlumniRoleRow[],
  now = new Date(),
) {
  const alumni = new Map<string, boolean>();
  for (const row of rows) {
    const discordUserId = row.discordUserId.trim();
    if (!discordSnowflakeSchema.safeParse(discordUserId).success) continue;
    alumni.set(
      discordUserId,
      (alumni.get(discordUserId) ?? false) ||
        row.alumniConfirmedAt !== null ||
        new Date(`${row.gradDate.slice(0, 10)}T23:59:59Z`) < now,
    );
  }
  return alumni;
}

export const alumniAssign = new CronBuilder({
  name: "alumni",
  color: 3,
}).addCron(
  "0 8 * * *", // every day 8am
  async () => {
    const roleId = await getDiscordConfigId("alumni_role");
    const rows = await db
      .select({
        alumniConfirmedAt: Member.alumniConfirmedAt,
        discordUserId: User.discordUserId,
        gradDate: Member.gradDate,
      })
      .from(Member)
      .innerJoin(User, eq(User.id, Member.userId));

    for (const [discordUserId, isAlumni] of planAlumniRoles(rows)) {
      try {
        if (isAlumni) await discord.addRoleToMember(discordUserId, roleId);
        else await discord.removeRoleFromMember(discordUserId, roleId);
      } catch (error) {
        // 10007 = Unknown Member; they left the guild.
        if ((error as { code?: number }).code === 10007) continue;
        logger.error(`Failed to sync alumni role for ${discordUserId}:`, error);
      }
    }
  },
);
