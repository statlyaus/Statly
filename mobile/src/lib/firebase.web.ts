import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';

import { firebaseConfig } from '~/config';

/** The browser preview used while developing (`npm run preview`). Nothing on the web ships. */
export const auth: Auth | null = firebaseConfig.apiKey
  ? getAuth(initializeApp(firebaseConfig))
  : null;

const emulator = process.env.EXPO_PUBLIC_AUTH_EMULATOR_URL;
if (auth && emulator) connectAuthEmulator(auth, emulator, { disableWarnings: true });
