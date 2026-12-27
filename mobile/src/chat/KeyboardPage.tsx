import { useHeaderHeight } from 'expo-router/react-navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, maxContentWidth } from '~/theme';

interface KeyboardPageProps {
  children: ReactNode;
  /** Rests on the keyboard, or on the home indicator when the keyboard is away. */
  footer: ReactNode;
}

/**
 * A conversation: a list that fills the page and a message box under it. Android draws edge to edge,
 * so the keyboard covers the page there too and the page has to make room for it itself.
 */
export function KeyboardPage({ children, footer }: KeyboardPageProps) {
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const typing = useKeyboardOpen();
  return (
    <KeyboardAvoidingView
      style={[styles.page, { paddingLeft: insets.left, paddingRight: insets.right }]}
      behavior="padding"
      keyboardVerticalOffset={headerHeight}
    >
      <View style={styles.list}>{children}</View>
      <View style={[styles.footer, { paddingBottom: typing ? 0 : insets.bottom }]}>
        <View style={styles.column}>{footer}</View>
      </View>
    </KeyboardAvoidingView>
  );
}

function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const shown = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () =>
      setOpen(true)
    );
    const hidden = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () =>
      setOpen(false)
    );
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return open;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.white },
  list: { flex: 1 },
  footer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairline,
    backgroundColor: colors.white,
  },
  column: { width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' },
});
