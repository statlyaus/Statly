import type { ReactNode } from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, space } from '~/theme';

import { Button } from './Button';
import { Screen } from './Screen';
import { Text } from './Text';

interface SheetProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * A choice made without leaving the page: a card sheet on iOS, a full page on Android. Closes on its
 * button, the iOS swipe down and the Android back button. Mount it to open it.
 */
export function Sheet({ title, onClose, children }: SheetProps) {
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  return (
    <Modal
      visible
      animationType={reduceMotion ? 'none' : 'slide'}
      presentationStyle="pageSheet"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <View
        accessibilityViewIsModal
        style={[
          styles.sheet,
          // The iOS card starts below the status bar already.
          Platform.OS === 'ios' ? null : { paddingTop: insets.top },
        ]}
      >
        <View
          style={[
            styles.header,
            { paddingLeft: insets.left + space.lg, paddingRight: insets.right + space.sm },
          ]}
        >
          <Text variant="heading" style={styles.title}>
            {title}
          </Text>
          <Button title="Close" variant="plain" onPress={onClose} />
        </View>
        <Screen>
          {children}
          <View style={{ height: Platform.OS === 'ios' ? 0 : insets.bottom }} />
        </Screen>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.page },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingTop: space.sm,
  },
  title: { flex: 1 },
});
