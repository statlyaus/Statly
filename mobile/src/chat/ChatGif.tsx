import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import type { SocialGif } from '@/types/social';

import { space } from '~/theme';
import { Text } from '~/ui/Text';

const WIDTH = 200;

/** A GIF sent from the site. It holds still for anyone who has asked their phone for less motion. */
export function ChatGif({ gif }: { gif: SocialGif }) {
  const reduceMotion = useReducedMotion();
  const [shape, setShape] = useState(4 / 3);
  const [failed, setFailed] = useState(false);
  if (failed) return <Text tone="secondary">This GIF did not load.</Text>;
  return (
    <View style={styles.box}>
      <Image
        source={{
          uri: `https://media.giphy.com/media/${encodeURIComponent(gif.id)}/${WIDTH}w${reduceMotion ? '_s' : ''}.gif`,
        }}
        accessible={false}
        style={{ width: WIDTH, aspectRatio: shape }}
        onLoad={({ source }) => {
          if (source.width && source.height) setShape(source.width / source.height);
        }}
        onError={() => setFailed(true)}
      />
      <Text variant="caption" tone="secondary">
        Powered by GIPHY
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({ box: { gap: space.xs } });
