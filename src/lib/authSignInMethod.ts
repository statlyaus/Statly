export function formatSignInMethod(providerIds?: string[]): string | null {
  if (!providerIds || providerIds.length === 0) return null;
  const providers = new Set(providerIds);
  if (providers.has('apple.com')) return 'Using Sign in with Apple';
  if (providers.has('google.com')) return 'Using Google';
  if (providers.has('facebook.com')) return 'Using Facebook';
  if (providers.has('password')) return 'Using email and password';
  return null;
}
