import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { colors, space } from '~/theme';
import { Button } from '~/ui/Button';
import { Text } from '~/ui/Text';

import { usePush } from './usePush';

const STORAGE_KEY = 'statly.push-card-answered';

export const PUSH_REASON =
  'Hear about it when your draft pick is up, a trade offer arrives, a waiver claim is decided or someone messages you.';

/** Offered once, on Home. After either answer it lives in Notification settings only. */
export function PushCard() {
  const { permission, turnOn } = usePush();
  const [answered, setAnswered] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void AsyncStorage.getItem(STORAGE_KEY).then((stored) => setAnswered(stored !== null));
  }, []);

  if (answered || permission !== 'ask') return null;

  const finish = () => {
    setAnswered(true);
    void AsyncStorage.setItem(STORAGE_KEY, 'yes');
  };
  return (
    <View style={styles.card}>
      <Text variant="heading">Get notifications</Text>
      <Text>{PUSH_REASON}</Text>
      <Button
        title="Turn on notifications"
        busy={busy}
        onPress={() => {
          setBusy(true);
          void turnOn().finally(finish);
        }}
      />
      <Button title="Not now" variant="plain" disabled={busy} onPress={finish} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: space.lg,
    padding: space.lg,
    gap: space.md,
    borderRadius: 12,
    backgroundColor: colors.tint,
  },
});
