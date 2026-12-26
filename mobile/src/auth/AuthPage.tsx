import { Image } from 'expo-image';
import type { ComponentProps, ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { space } from '~/theme';
import { Notice } from '~/ui/Notice';
import { Screen } from '~/ui/Screen';
import { Text } from '~/ui/Text';

interface AuthPageProps {
  title: string;
  message?: string;
  /** The first page has no navigation bar, so it carries the logo and clears the status bar itself. */
  first?: boolean;
  children: ReactNode;
}

export function AuthPage({ title, message, first = false, children }: AuthPageProps) {
  const insets = useSafeAreaInsets();
  return (
    <Screen>
      <View style={[styles.page, first && { paddingTop: insets.top + space.xl }]}>
        {first ? (
          <Image
            source={require('../../assets/icon.png')}
            style={styles.logo}
            accessibilityLabel="Statly"
          />
        ) : null}
        <View style={styles.words}>
          <Text variant="title">{title}</Text>
          {message ? <Text tone="secondary">{message}</Text> : null}
        </View>
        {children}
      </View>
    </Screen>
  );
}

/** The page is already padded, so its messages line up with its fields. */
export function AuthNotice(props: ComponentProps<typeof Notice>) {
  return (
    <View style={styles.notice}>
      <Notice {...props} />
    </View>
  );
}

const styles = StyleSheet.create({
  notice: { marginHorizontal: -space.lg },
  page: { width: '100%', maxWidth: 480, alignSelf: 'center', padding: space.lg, gap: space.xl },
  logo: { width: 64, height: 64, borderRadius: 14 },
  words: { gap: space.sm },
});
