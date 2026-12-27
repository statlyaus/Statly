import 'server-only';

import { prisma } from '@/lib/prisma';

/** Enough for anyone's own phones and tablets. The one not opened for longest makes room. */
export const MAX_PUSH_DEVICES_PER_USER = 10;

/** Signs a phone up for the coach's notifications, moving it from whoever used the app on it last. */
export async function registerPushDevice(input: {
  userId: string;
  token: string;
  platform: 'ios' | 'android';
}): Promise<void> {
  const { userId, token, platform } = input;
  const lastSeenAt = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.pushDevice.upsert({
      where: { token },
      create: { userId, token, platform, lastSeenAt },
      update: { userId, platform, lastSeenAt },
    });
    const surplus = await tx.pushDevice.findMany({
      where: { userId },
      orderBy: [{ lastSeenAt: 'desc' }, { id: 'desc' }],
      skip: MAX_PUSH_DEVICES_PER_USER,
      select: { id: true },
    });
    if (surplus.length > 0) {
      await tx.pushDevice.deleteMany({ where: { id: { in: surplus.map(({ id }) => id) } } });
    }
  });
}

/** Stops notifications to one of the coach's own phones. A token that is not theirs is left alone. */
export async function removePushDevice(input: { userId: string; token: string }): Promise<void> {
  await prisma.pushDevice.deleteMany({ where: input });
}
