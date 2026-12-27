import type { Persistence, ReactNativeAsyncStorage } from '@firebase/auth';

// Firebase ships this in its React Native bundle, but lists its web typings first.
declare module '@firebase/auth' {
  export function getReactNativePersistence(storage: ReactNativeAsyncStorage): Persistence;
}
