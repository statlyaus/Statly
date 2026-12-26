import { Redirect } from 'expo-router';

import { useAuth } from '~/auth/AuthProvider';

export default function Start() {
  const { user } = useAuth();
  return <Redirect href={user ? '/home' : '/sign-in'} />;
}
