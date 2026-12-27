'use client';

import { useAuth } from '@/contexts/AuthContext';
import DashboardLoading from '@/components/dashboard/DashboardLoading';
import ModularDashboard from '@/components/dashboard/ModularDashboard';
import AppLayout from '@/components/navigation/AppLayout';
import type { ManagerHome } from '@/server/dashboard/managerHome';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function DashboardClient({
  showBasketball,
  initialUserId = null,
  initialHome = null,
}: {
  readonly showBasketball: boolean;
  readonly initialUserId?: string | null;
  readonly initialHome?: ManagerHome | null;
}) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login?next=%2Fdashboard');
    }
  }, [loading, router, user]);

  if (!user) {
    if (loading && initialUserId && initialHome) {
      return (
        <AppLayout showBasketball={showBasketball}>
          <ModularDashboard userId={initialUserId} initialHome={initialHome} />
        </AppLayout>
      );
    }
    return <DashboardLoading />;
  }

  return (
    <AppLayout showBasketball={showBasketball}>
      <ModularDashboard user={user} initialHome={initialHome} />
    </AppLayout>
  );
}
