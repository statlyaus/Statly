import NativeSegmentedControl, {
  type SegmentedControlProps,
} from '@react-native-segmented-control/segmented-control';
import type { ComponentType } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';

import { colors, space } from '~/theme';

// The library's own class typing does not survive this version of React Native, and leaves out testIDS.
const SegmentedControl = NativeSegmentedControl as unknown as ComponentType<
  SegmentedControlProps & { testIDS: string[] }
>;

interface SegmentsProps {
  /** Two to four short view names. */
  labels: string[];
  selected: number;
  onSelect: (index: number) => void;
}

/** The system's segmented control, for a page with two to four views. */
export function Segments({ labels, selected, onSelect }: SegmentsProps) {
  const { fontScale } = useWindowDimensions();
  return (
    <View style={styles.box}>
      <SegmentedControl
        values={labels}
        selectedIndex={selected}
        onChange={(event) => onSelect(event.nativeEvent.selectedSegmentIndex)}
        appearance="light"
        fontStyle={{ color: colors.ink }}
        activeFontStyle={{ color: colors.ink, fontWeight: '700' }}
        // Off iOS the library speaks a segment's test id as its name.
        testIDS={labels}
        // Off iOS only the line of text would take a tap; this makes it the control's full height.
        tabStyle={{ alignSelf: 'stretch' }}
        style={Platform.OS === 'ios' ? undefined : { height: Math.max(48, 30 * fontScale) }}
      />
    </View>
  );
}

const styles = StyleSheet.create({ box: { marginHorizontal: space.lg } });
