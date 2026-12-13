import type { Metadata } from 'next';
import type { ReactElement } from 'react';
import { redirect } from 'next/navigation';

import { AuthProvider } from '@/contexts/AuthContext';
import MotionPreferenceProvider from '@/providers/MotionPreferenceProvider';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { logger } from '@/lib/logger';
import { canUseBasketball } from '@/server/basketball/basketballAccess';
import { loadManagerHome, type ManagerHome } from '@/server/dashboard/managerHome';
import DashboardClient from './DashboardClient';

export const metadata: Metadata = { title: 'Dashboard | Statly' };

export default async function DashboardPage(): Promise<ReactElement> {
  const userId = await getAuthenticatedUserIdFromServerContext();
  if (!userId) {
    redirect('/login');
  }

  let initialHome: ManagerHome | null = null;
  try {
    initialHome = await loadManagerHome({ userId });
  } catch (error) {
    logger.error('Failed to preload manager home on server', error);
  }

  return (
    <MotionPreferenceProvider>
      <AuthProvider initialUserId={userId}>
        <DashboardClient
          showBasketball={canUseBasketball(userId)}
          initialUserId={userId}
          initialHome={initialHome}
        />
      </AuthProvider>
    </MotionPreferenceProvider>
  );
}
