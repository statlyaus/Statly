import * as WebBrowser from 'expo-web-browser';
import { StyleSheet, View } from 'react-native';

import { links } from '~/config';
import { space } from '~/theme';
import { Button } from '~/ui/Button';
import { Text } from '~/ui/Text';

/** Shown wherever an account can be made, before it is made. */
export function TermsLine() {
  return (
    <View>
      <Text variant="caption" tone="secondary" style={styles.words}>
        By continuing you agree to the terms of use, including its rules for chat: no abuse, hate or
        harassment.
      </Text>
      <View style={styles.links}>
        <Button
          title="Read the terms"
          variant="plain"
          onPress={() => void WebBrowser.openBrowserAsync(links.terms)}
        />
        <Button
          title="Read the privacy policy"
          variant="plain"
          onPress={() => void WebBrowser.openBrowserAsync(links.privacy)}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  words: { textAlign: 'center' },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.xs },
});
