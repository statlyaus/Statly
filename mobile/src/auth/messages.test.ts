import { authMessage, isCancelled, providerMessage } from './messages';

const failed = (code: string) => Object.assign(new Error('raw words'), { code });

it('never shows raw Firebase words', () => {
  expect(authMessage(failed('auth/something-new'))).toBe('Sign-in did not work. Try again.');
  expect(authMessage(new Error('raw words'))).toBe('Sign-in did not work. Try again.');
});

it('does not say whether an address has an account', () => {
  const same = authMessage(failed('auth/invalid-credential'));
  expect(authMessage(failed('auth/user-not-found'))).toBe(same);
  expect(authMessage(failed('auth/wrong-password'))).toBe(same);
});

it('does not blame a password nobody typed when Google is refused', () => {
  expect(providerMessage(failed('auth/invalid-credential'), 'Google')).toMatch(/^Google sign-in/);
  expect(providerMessage(failed('auth/user-disabled'), 'Apple')).toMatch(/turned off/);
});

it('treats a closed sheet as a choice', () => {
  expect(isCancelled(failed('ERR_REQUEST_CANCELED'))).toBe(true);
  expect(isCancelled(failed('auth/network-request-failed'))).toBe(false);
});
