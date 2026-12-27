import AsyncStorage from '@react-native-async-storage/async-storage';
import { initializeApp } from 'firebase/app';
import {
  connectAuthEmulator,
  getReactNativePersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth';

import { firebaseConfig } from '~/config';

/** Null when the build carries no Firebase settings, so the sign-in page can say so. */
export const auth: Auth | null = firebaseConfig.apiKey
  ? initializeAuth(initializeApp(firebaseConfig), {
      persistence: getReactNativePersistence(AsyncStorage),
    })
  : null;

// Set only for local and CI builds; `app.config.ts` refuses it in a store build.
const emulator = process.env.EXPO_PUBLIC_AUTH_EMULATOR_URL;
if (auth && emulator) connectAuthEmulator(auth, emulator, { disableWarnings: true });
