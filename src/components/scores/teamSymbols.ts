import {
  Anchor,
  Axe,
  Bike,
  Bird,
  Bomb,
  Bug,
  Cat,
  Clover,
  Compass,
  Crown,
  Dices,
  Dog,
  Drill,
  Drum,
  Feather,
  Fish,
  Flag,
  Flame,
  Gem,
  Ghost,
  Glasses,
  Guitar,
  Hammer,
  Lightbulb,
  Magnet,
  Medal,
  Moon,
  Mountain,
  PawPrint,
  Pizza,
  Puzzle,
  Rabbit,
  Radar,
  Rocket,
  Sailboat,
  Shell,
  Shield,
  Skull,
  Snowflake,
  Sprout,
  Squirrel,
  Star,
  Sun,
  Swords,
  Target,
  Tent,
  Tornado,
  TreePine,
  Trophy,
  Turtle,
  Umbrella,
  Waves,
  Zap,
  type LucideIcon,
} from 'lucide-react';

/** `--team-1` to `--team-9` in `src/index.css`. */
const TEAM_COLOURS = 9;

/** Words in a team name that pick its symbol. The first match wins. */
const NAMED_SYMBOLS: ReadonlyArray<readonly [RegExp, LucideIcon]> = [
  [/pirate|skull|bone|dead|reaper/, Skull],
  [/\b(king|queen|royal|prince|crown)/, Crown],
  [/crew|dock|\bport\b|anchor|sailor|navy/, Anchor],
  [/wing|bird|magpie|eagle|hawk|crow|swan|duck/, Bird],
  [/ghost|phantom|spirit|behind/, Ghost],
  [/fire|flame|\bhot\b|burn|blaze|\bheat\b/, Flame],
  [/thunder|lightning|bolt|electric|power|volt/, Zap],
  [/forward|bullseye|target|sniper|sharp/, Target],
  [/boundary|flag/, Flag],
  [/dog|hound|pup|wolf|dingo/, Dog],
  [/\bcats?\b|tiger|lion|panther/, Cat],
  [/rover|bear|paw|beast/, PawPrint],
  [/fish|shark|barra/, Fish],
  [/wave|surf|tide|\bbay\b|beach/, Waves],
  [/storm|cyclone|tornado|hurricane/, Tornado],
  [/rocket|space|\bjets?\b|rocker/, Rocket],
  [/knight|warrior|gladiator|viking/, Swords],
  [/\bstars?\b/, Star],
  [/giant|mountain|hill/, Mountain],
  [/hammer|smash|tradie/, Hammer],
  [/champ|premier|dynasty/, Trophy],
];

/** For every other name. */
const SYMBOLS: readonly LucideIcon[] = [
  Flame,
  Zap,
  Star,
  Rocket,
  Shield,
  Swords,
  Mountain,
  Feather,
  Gem,
  Sailboat,
  Target,
  Tornado,
  TreePine,
  Hammer,
  Axe,
  Snowflake,
  Moon,
  Rabbit,
  Squirrel,
  Turtle,
  Bug,
  Drum,
  Guitar,
  Bomb,
  Bike,
  Clover,
  Compass,
  Dices,
  Drill,
  Glasses,
  Lightbulb,
  Magnet,
  Medal,
  Pizza,
  Puzzle,
  Radar,
  Shell,
  Sprout,
  Sun,
  Tent,
  Umbrella,
];

function hashOf(value: string): number {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  // Mixes the bits, or names with the same ending lean towards the same few colours.
  hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d);
  return (hash ^ (hash >>> 12)) >>> 0;
}

/**
 * The symbol and colour of a team that has not uploaded its own. Both come from the name alone, so a
 * team looks the same on every page.
 */
export function teamSymbolOf(teamName: string): { Icon: LucideIcon; colour: string } {
  const name = teamName.trim().toLowerCase();
  const hash = hashOf(name);
  return {
    Icon:
      NAMED_SYMBOLS.find(([words]) => words.test(name))?.[1] ??
      SYMBOLS[Math.floor(hash / TEAM_COLOURS) % SYMBOLS.length]!,
    colour: `var(--team-${(hash % TEAM_COLOURS) + 1})`,
  };
}
