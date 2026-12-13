import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { AuthProvider } from '@/contexts/AuthContext';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { canUseBasketball } from '@/server/basketball/basketballAccess';
import DashboardClient from './DashboardClient';

export const metadata: Metadata = { title: 'Dashboard | Statly' };

export default async function DashboardPage() {
  const userId = await getAuthenticatedUserIdFromServerContext();
  if (!userId) {
    redirect('/login');
  }

  return (
    <AuthProvider>
      <DashboardClient showBasketball={canUseBasketball(userId)} />
    </AuthProvider>
  );
}
