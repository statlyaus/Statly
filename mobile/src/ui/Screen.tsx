import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import { colors, maxContentWidth, space } from '~/theme';

interface ScreenProps {
  children: ReactNode;
  /** Pull to refresh. */
  onRefresh?: () => void;
  refreshing?: boolean;
  /** Stays above the keyboard and the home indicator. */
  footer?: ReactNode;
}

/**
 * A scrolling page. Navigation bars, the notch and the home indicator are left to the system insets,
 * and content keeps a readable width on tablets.
 */
export function Screen({ children, onRefresh, refreshing = false, footer }: ScreenProps) {
  return (
    <KeyboardAvoidingView
      style={styles.page}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentContainerStyle={styles.content}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.cobalt}
              colors={[colors.cobalt]}
            />
          ) : undefined
        }
      >
        <View style={styles.column}>{children}</View>
      </ScrollView>
      {footer}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.page },
  content: { flexGrow: 1, paddingVertical: space.lg },
  column: { width: '100%', maxWidth: maxContentWidth, alignSelf: 'center', gap: space.xl },
});
