'use client';

import { useAuth } from '@/contexts/AuthContext';
import DashboardLoading from '@/components/dashboard/DashboardLoading';
import UserDashboard from '@/components/dashboard/UserDashboard';
import AppLayout from '@/components/navigation/AppLayout';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function DashboardClient({ showBasketball }: { readonly showBasketball: boolean }) {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login?next=%2Fdashboard');
    }
  }, [loading, router, user]);

  if (loading || !user) {
    return <DashboardLoading />;
  }

  return (
    <AppLayout showBasketball={showBasketball}>
      <UserDashboard user={user} />
    </AppLayout>
  );
}
