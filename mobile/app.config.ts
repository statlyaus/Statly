import type { ExpoConfig } from 'expo/config';

/**
 * Store identity and native settings. Values that differ per machine or account come from the
 * environment (`.env.example`); none of them is a secret, and a missing one switches its feature off.
 */
const COBALT = '#1a2cff';
const BUNDLE_ID = 'au.com.statly.fantasy';

const googleIosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? '';
const googleServicesFile = process.env.GOOGLE_SERVICES_JSON;
const easProjectId = process.env.EAS_PROJECT_ID;

const testBackend = process.env.EXPO_PUBLIC_API_ORIGIN?.startsWith('http://') ?? false;

if (process.env.EAS_BUILD_PROFILE === 'production') {
  const problems = [
    testBackend && 'EXPO_PUBLIC_API_ORIGIN points at a test server',
    process.env.EXPO_PUBLIC_AUTH_EMULATOR_URL && 'EXPO_PUBLIC_AUTH_EMULATOR_URL is set',
    !process.env.EXPO_PUBLIC_FIREBASE_API_KEY && 'EXPO_PUBLIC_FIREBASE_API_KEY is missing',
    !easProjectId && 'EAS_PROJECT_ID is missing, so notifications would not work',
    process.env.EAS_BUILD_PLATFORM === 'android' &&
      !googleServicesFile &&
      'GOOGLE_SERVICES_JSON is missing, so notifications would not work',
  ].filter(Boolean);
  if (problems.length) throw new Error(`Not a store build: ${problems.join('; ')}.`);
}

const config: ExpoConfig = {
  name: 'Statly Fantasy',
  slug: 'statly-fantasy',
  version: '1.0.0',
  scheme: 'statly',
  orientation: 'default',
  userInterfaceStyle: 'light',
  icon: './assets/icon.png',
  ios: {
    bundleIdentifier: BUNDLE_ID,
    supportsTablet: true,
    usesAppleSignIn: true,
    associatedDomains: ['applinks:fantasy.statly.com.au'],
    config: { usesNonExemptEncryption: false },
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyTrackingDomains: [],
      NSPrivacyCollectedDataTypes: [
        ...[
          'EmailAddress',
          'Name',
          'UserID',
          'DeviceID',
          'EmailsOrTextMessages',
          'OtherUserContent',
        ].map((type) => ({
          NSPrivacyCollectedDataType: `NSPrivacyCollectedDataType${type}`,
          NSPrivacyCollectedDataTypeLinked: true,
          NSPrivacyCollectedDataTypeTracking: false,
          NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality'],
        })),
        {
          NSPrivacyCollectedDataType: 'NSPrivacyCollectedDataTypeCrashData',
          NSPrivacyCollectedDataTypeLinked: false,
          NSPrivacyCollectedDataTypeTracking: false,
          NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality'],
        },
      ],
    },
  },
  android: {
    package: BUNDLE_ID,
    // The Firebase refresh token lives in app storage, so it must not leave the phone in a backup.
    allowBackup: false,
    adaptiveIcon: {
      backgroundColor: COBALT,
      foregroundImage: './assets/adaptive-foreground.png',
      monochromeImage: './assets/adaptive-foreground.png',
    },
    predictiveBackGestureEnabled: true,
    ...(googleServicesFile ? { googleServicesFile } : {}),
    intentFilters: [
      {
        action: 'VIEW',
        autoVerify: true,
        data: [{ scheme: 'https', host: 'fantasy.statly.com.au', pathPrefix: '/leagues/join' }],
        category: ['BROWSABLE', 'DEFAULT'],
      },
    ],
    blockedPermissions: [
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
    ],
  },
  plugins: [
    'expo-router',
    'expo-apple-authentication',
    [
      'expo-splash-screen',
      { backgroundColor: COBALT, image: './assets/splash.png', imageWidth: 160 },
    ],
    // Plain HTTP only reaches a test server; a store build has none.
    ...(testBackend
      ? [
          ['expo-build-properties', { android: { usesCleartextTraffic: true } }] as [
            string,
            { android: { usesCleartextTraffic: boolean } },
          ],
        ]
      : []),
    ['expo-notifications', { icon: './assets/notification.png', color: COBALT }],
    // Google's iOS SDK needs its reversed client id as a URL scheme; without one the button is hidden.
    ...(googleIosClientId
      ? [
          [
            '@react-native-google-signin/google-signin',
            { iosUrlScheme: googleIosClientId.split('.').reverse().join('.') },
          ] as [string, { iosUrlScheme: string }],
        ]
      : []),
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
  extra: easProjectId ? { eas: { projectId: easProjectId } } : {},
};

export default config;
