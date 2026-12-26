import { Alert, Platform } from 'react-native';

interface Question {
  title: string;
  message?: string;
  /** The verb on the button, never "OK". */
  action: string;
  destructive?: boolean;
}

/** The system's own dialog. Resolves false when it is dismissed. */
export function confirm({
  title,
  message,
  action,
  destructive = false,
}: Question): Promise<boolean> {
  // React Native has no dialog in the browser preview.
  if (Platform.OS === 'web') {
    return Promise.resolve(window.confirm([title, message].filter(Boolean).join('\n')));
  }
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        {
          text: action,
          style: destructive ? 'destructive' : 'default',
          onPress: () => resolve(true),
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) }
    );
  });
}
