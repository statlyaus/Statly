import { useState, type ReactElement } from 'react';
import {
  ActionSheetIOS,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, maxContentWidth, space, touchTarget } from '~/theme';
import { Text } from '~/ui/Text';

export interface Action {
  title: string;
  destructive?: boolean;
  onPress: () => void;
}

interface Question {
  title: string;
  actions: Action[];
}

/** The system action sheet on iOS and a bottom sheet elsewhere. Render `sheet` once in the page. */
export function useActionSheet(): { ask: (question: Question) => void; sheet: ReactElement } {
  const [open, setOpen] = useState<Question | null>(null);
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const close = () => setOpen(null);

  function ask({ title, actions }: Question) {
    if (Platform.OS !== 'ios') return setOpen({ title, actions });
    const red = actions.flatMap((action, index) => (action.destructive ? [index] : []));
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        options: [...actions.map((action) => action.title), 'Cancel'],
        cancelButtonIndex: actions.length,
        destructiveButtonIndex: red,
        userInterfaceStyle: 'light',
      },
      (index) => actions[index]?.onPress()
    );
  }

  const sheet = (
    <Modal
      visible={open !== null}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType={reduceMotion ? 'none' : 'fade'}
      onRequestClose={close}
    >
      <View style={styles.page}>
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={close}
        />
        <ScrollView
          style={styles.sheet}
          contentContainerStyle={{ paddingBottom: insets.bottom + space.sm }}
          accessibilityViewIsModal
        >
          <Text variant="caption" tone="secondary" accessibilityRole="header" style={styles.title}>
            {open?.title}
          </Text>
          {[...(open?.actions ?? []), { title: 'Cancel', onPress: () => undefined } as Action].map(
            (action, index) => (
              <Pressable
                key={index}
                accessibilityRole="button"
                onPress={() => {
                  close();
                  action.onPress();
                }}
                android_ripple={{ color: 'rgba(0,0,0,0.08)' }}
                style={styles.action}
              >
                <Text tone={action.destructive ? 'danger' : 'default'}>{action.title}</Text>
              </Pressable>
            )
          )}
        </ScrollView>
      </View>
    </Modal>
  );
  return { ask, sheet };
}

const styles = StyleSheet.create({
  page: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(17,17,17,0.6)' },
  sheet: {
    flexGrow: 0,
    maxHeight: '80%',
    width: '100%',
    maxWidth: maxContentWidth,
    alignSelf: 'center',
    backgroundColor: colors.white,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  title: { padding: space.lg, paddingBottom: space.sm },
  action: {
    minHeight: touchTarget + 4,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
});
