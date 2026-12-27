import { useQuery } from '@tanstack/react-query';
import { multiFactor, reload, type User } from 'firebase/auth';

const METHODS: Record<string, string> = {
  password: 'Email and password',
  'apple.com': 'Apple',
  'google.com': 'Google',
  'facebook.com': 'Facebook',
};

function snapshot(user: User) {
  const providers = user.providerData.map(({ providerId }) => providerId);
  return {
    displayName: user.displayName ?? '',
    email: user.email,
    emailVerified: user.emailVerified,
    hasPassword: providers.includes('password'),
    methods: providers.map((id) => METHODS[id] ?? id).join(', '),
    twoStep: multiFactor(user).enrolledFactors.length > 0,
  };
}

/** The sign-in as Firebase has it now: a link tapped in the mail app verifies it behind our back. */
export function useProfile(user: User) {
  return useQuery({
    queryKey: ['account', 'profile', user.uid],
    queryFn: async () => {
      await reload(user);
      return snapshot(user);
    },
    initialData: () => snapshot(user),
    initialDataUpdatedAt: 0,
    staleTime: 0,
  });
}
