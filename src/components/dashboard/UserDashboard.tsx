import type { AuthUser } from '@/contexts/AuthContext';
import type { ManagerHome } from '@/server/dashboard/managerHome';
import ModularDashboard from './ModularDashboard';

interface UserDashboardProps {
  user?: AuthUser | null;
  userId?: string;
  initialHome?: ManagerHome | null;
}

export default function UserDashboard({ user, userId, initialHome }: UserDashboardProps) {
  return <ModularDashboard user={user} userId={userId} initialHome={initialHome} />;
}
