import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '~/auth/AuthProvider';

import { askPermission, pushAvailable, readPermission, registerDevice } from './device';

/**
 * Whether this device can be notified, read again each time the app comes to the front because the
 * answer changes in the system's settings. Registers the device once the coach has said yes.
 */
export function usePush() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const permissionKey = ['push', user?.uid, 'permission'];
  const permission = useQuery({
    queryKey: permissionKey,
    queryFn: readPermission,
    enabled: pushAvailable && user !== null,
    staleTime: 0,
    networkMode: 'always',
  });
  const registration = useQuery({
    queryKey: ['push', user?.uid, 'registration'],
    queryFn: () => registerDevice(),
    enabled: permission.data === 'on' && user !== null,
    staleTime: Infinity,
    retry: 2,
  });

  return {
    /** Null while unknown, and always in a build that cannot send notifications. */
    permission: permission.data ?? null,
    registration,
    turnOn: async () => {
      const answer = await askPermission();
      queryClient.setQueryData(permissionKey, answer);
      return answer;
    },
  };
}
