import 'server-only';

import type { Prisma } from '@prisma/client';

import { prisma } from '@/lib/prisma';

/**
 * Changes a member's stored notification settings from what they are now. The row is locked first:
 * an email unsubscribe and a settings save write the same JSON, and neither may undo the other.
 */
export async function updateNotificationSettings(
  memberId: string,
  change: (stored: Prisma.JsonObject) => Prisma.InputJsonObject
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "LeagueMember" WHERE "id" = ${memberId} FOR UPDATE`;
    const member = await tx.leagueMember.findUniqueOrThrow({
      where: { id: memberId },
      select: { notificationSettingsJson: true },
    });
    const stored = member.notificationSettingsJson;
    await tx.leagueMember.update({
      where: { id: memberId },
      data: {
        notificationSettingsJson: change(
          stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {}
        ),
      },
    });
  });
}
