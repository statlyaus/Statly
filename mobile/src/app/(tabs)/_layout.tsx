import { NativeTabs } from 'expo-router/native-tabs';

import { colors } from '~/theme';

export const unstable_settings = { anchor: 'home' };

/** The system tab bar: SF Symbols on iOS, Material icons on Android. */
export default function TabsLayout() {
  return (
    <NativeTabs
      tintColor={colors.cobalt}
      indicatorColor={colors.tint}
      // Android hides the labels of all but the open tab once there are more than three.
      labelVisibilityMode="labeled"
    >
      {TABS.map(({ name, label, sf, sfSelected, md }) => (
        <NativeTabs.Trigger key={name} name={name}>
          <NativeTabs.Trigger.Label>{label}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf={{ default: sf, selected: sfSelected }} md={md} />
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}

const TABS = [
  { name: 'home', label: 'Home', sf: 'house', sfSelected: 'house.fill', md: 'home' },
  { name: 'team', label: 'My team', sf: 'person.3', sfSelected: 'person.3.fill', md: 'groups' },
  {
    name: 'matchup',
    label: 'Matchup',
    sf: 'sportscourt',
    sfSelected: 'sportscourt.fill',
    md: 'scoreboard',
  },
  {
    name: 'players',
    label: 'Players',
    sf: 'magnifyingglass',
    sfSelected: 'magnifyingglass',
    md: 'search',
  },
  {
    name: 'chat',
    label: 'Chat',
    sf: 'bubble.left.and.bubble.right',
    sfSelected: 'bubble.left.and.bubble.right.fill',
    md: 'forum',
  },
] as const;
