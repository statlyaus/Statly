/**
 * Player names the public trade pages correct on the way in (owner, 2026-11-29). These seven reach
 * the outcomes database, and so every trade story bundle, without their apostrophe. The proper fix is
 * a reviewed name correction in that database, which lives only in the grading snapshot; until then
 * the pages restore the spelling here. Each correction is keyed by player id and applies only while
 * the bundle still holds the unpunctuated name, so a bundle that has been fixed upstream, or a
 * different player, is left alone. Ids and matching never use these names.
 */
const CORRECTIONS: ReadonlyMap<string, { readonly from: string; readonly to: string }> = new Map([
  [
    'player:1d2e693d60033efdc66a9b547c42568b187abb555526279cf8726c77e7677e5a',
    { from: 'Connor OSullivan', to: "Connor O'Sullivan" },
  ],
  [
    'player:727d02f2e901310ed83cccf7bfb3042e4d243c9fcfb5ca3fd26da7dfb679eb01',
    { from: 'Jaeger OMeara', to: "Jaeger O'Meara" },
  ],
  [
    'player:abf1c12b8d2186c50b50cd313baa2c80ac686aa196f08155d294e78e9644027f',
    { from: 'Hudson OKeeffe', to: "Hudson O'Keeffe" },
  ],
  [
    'player:be82dfe554ce2668a9f94b867ec9561cd9ef49e91b6b165e598e4c1cbd4cb30c',
    { from: 'Massimo DAmbrosio', to: "Massimo D'Ambrosio" },
  ],
  [
    'player:d78438efa08068652ab3e05ec6d8974f0749e51f7c2f217b52de7e47d10f73bd',
    { from: 'Nathan ODriscoll', to: "Nathan O'Driscoll" },
  ],
  [
    'player:e37d4ae9062d9ef0e8c493620efe9e3f2dd20dbbd52a393ab718b9aaddde6ba2',
    { from: 'Harry OFarrell', to: "Harry O'Farrell" },
  ],
  [
    'player:f1813531dcf558b6c46b2b1929fa7c623474465514aef0b1db51dde1515a2f47',
    { from: 'Ronin OConnor', to: "Ronin O'Connor" },
  ],
]);

/** The bundle's player names, with the listed spellings corrected. */
export function correctPlayerNames(
  players: readonly (readonly [string, string])[]
): [string, string][] {
  return players.map(([playerId, name]) => {
    const correction = CORRECTIONS.get(playerId);
    return [playerId, correction?.from === name ? correction.to : name];
  });
}
