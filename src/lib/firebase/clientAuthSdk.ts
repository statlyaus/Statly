/**
 * The parts of Firebase Auth the app shell uses, with the configured client. Import it through
 * `loadClientAuth` so pages do not wait for it. Sign-in screens import it directly: a browser blocks
 * a sign-in pop-up that opens after a download instead of on the tap.
 */
export {
  FacebookAuthProvider,
  GoogleAuthProvider,
  OAuthProvider,
  TotpMultiFactorGenerator,
  createUserWithEmailAndPassword,
  getMultiFactorResolver,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
export { auth, authEmulatorReady } from './clientAuth';
