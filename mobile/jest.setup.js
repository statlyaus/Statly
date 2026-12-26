jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
// Both ship modules Jest cannot read. A test that needs a sign-in mocks `~/auth/AuthProvider`.
jest.mock('~/lib/firebase', () => ({ auth: null }));
jest.mock('@sentry/react-native', () => ({ captureException: jest.fn() }));
