import { useRouter } from 'expo-router';

import { Row, Section } from '~/ui/List';
import { Sheet } from '~/ui/Sheet';

import { PlayerLine } from './PlayerLine';
import {
  averages,
  candidatesFor,
  findAssignment,
  gameLine,
  placePlayer,
  removeFromSpot,
  slotCode,
  slotName,
  spotsFor,
  type Assignment,
  type Spot,
} from './teamModel';
import type { LineupAnswer, SquadPlayer } from './teamTypes';

/** What the coach tapped: a lineup spot to fill, or a bench player to place. */
export type Pick = { kind: 'spot'; spot: Spot } | { kind: 'bench'; playerId: string };

interface PickSheetProps {
  pick: Pick;
  data: LineupAnswer;
  assignments: readonly Assignment[];
  timeZone: string;
  now: Date;
  onChange: (next: Assignment[]) => void;
  onClose: () => void;
}

const spotName = (spot: Spot) => `${slotName(spot.slot)} ${spot.slotIndex + 1}`;

export function PickSheet(props: PickSheetProps) {
  const { pick, data } = props;
  const player =
    pick.kind === 'bench'
      ? data.rosterPlayers.find((entry) => entry.playerId === pick.playerId)
      : null;
  if (pick.kind === 'spot') return <SpotSheet {...props} spot={pick.spot} />;
  return player ? <BenchSheet {...props} player={player} /> : null;
}

function SpotSheet({
  spot,
  data,
  assignments,
  timeZone,
  now,
  onChange,
  onClose,
}: PickSheetProps & { spot: Spot }) {
  const occupantId = findAssignment(assignments, spot)?.playerId;
  const occupant = data.rosterPlayers.find((player) => player.playerId === occupantId);
  const candidates = candidatesFor(spot, assignments, data, now);
  return (
    <Sheet title={spotName(spot)} onClose={onClose}>
      {occupant ? (
        <Section title={occupant.name}>
          <PlayerPageRow player={occupant} onClose={onClose} />
          <Row
            title="Move to the bench"
            tone="link"
            onPress={() => onChange(removeFromSpot(assignments, spot))}
          />
        </Section>
      ) : null}
      <Section
        title={occupant ? 'Swap with' : 'Choose a player'}
        footer={
          candidates.length === 0
            ? `Nobody else in your squad can play ${slotName(spot.slot).toLowerCase()} right now.`
            : 'Season averages per game. Players whose game has started are left out.'
        }
      >
        {candidates.map(({ player, from }) => (
          <PlayerLine
            key={player.playerId}
            name={player.name}
            club={player.club}
            position={player.position}
            detail={[gameLine(player, timeZone), from ? `Now in ${spotName(from)}` : null]
              .filter(Boolean)
              .join('. ')}
            warning={player.injury?.label}
            stats={averages(data.playerStats, player.playerId)}
            accessibilityHint={`Puts them in ${spotName(spot)}`}
            onPress={() => onChange(placePlayer(assignments, player.playerId, spot))}
          />
        ))}
      </Section>
    </Sheet>
  );
}

function BenchSheet({
  player,
  data,
  assignments,
  now,
  onChange,
  onClose,
}: PickSheetProps & { player: SquadPlayer }) {
  const nameOf = (playerId: string | undefined) =>
    data.rosterPlayers.find((entry) => entry.playerId === playerId)?.name;
  const spots = spotsFor(player, assignments, data, now);
  return (
    <Sheet title={player.name} onClose={onClose}>
      <Section>
        <PlayerPageRow player={player} onClose={onClose} />
      </Section>
      <Section
        title="Put in the lineup"
        footer={
          spots.length === 0
            ? `No spot that suits ${player.name} can change right now.`
            : 'Whoever is in the spot goes to the bench.'
        }
      >
        {spots.map((spot) => {
          const occupant = nameOf(findAssignment(assignments, spot)?.playerId);
          return (
            <Row
              key={spot.id}
              title={occupant ? `Replace ${occupant}` : 'Empty spot'}
              value={`${slotCode(spot.slot)} ${spot.slotIndex + 1}`}
              accessibilityLabel={`${occupant ? `Replace ${occupant}` : 'Empty spot'}, ${spotName(spot)}`}
              onPress={() => onChange(placePlayer(assignments, player.playerId, spot))}
            />
          );
        })}
      </Section>
    </Sheet>
  );
}

function PlayerPageRow({ player, onClose }: { player: SquadPlayer; onClose: () => void }) {
  const router = useRouter();
  return (
    <Row
      title="See stats and news"
      tone="link"
      opens
      accessibilityLabel={`See ${player.name}’s page`}
      onPress={() => {
        onClose();
        router.push({ pathname: '/player/[id]', params: { id: player.playerId } });
      }}
    />
  );
}
