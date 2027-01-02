import { useRouter } from 'expo-router';
import { Fragment } from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import type { HomeLeague } from '~/api/types';
import { LeagueGate } from '~/league/LeagueGate';
import { colors, maxDenseFontScale, space, touchTarget } from '~/theme';
import { Badge } from '~/ui/Badge';
import { Row, Section } from '~/ui/List';
import { Screen } from '~/ui/Screen';
import { Empty, QueryView } from '~/ui/States';
import { Text } from '~/ui/Text';

import { useStandings } from './ladderApi';
import {
  finalsLine,
  finalsTitle,
  finalsWords,
  ladderStatus,
  spokenTeam,
  streakWords,
} from './ladderModel';
import type { LadderTeam, StandingsAnswer } from './ladderTypes';

export default function LadderPage() {
  return (
    <LeagueGate>{(league) => <LeagueLadder key={league.leagueId} league={league} />}</LeagueGate>
  );
}

function LeagueLadder({ league }: { league: HomeLeague }) {
  const standings = useStandings(league.leagueId);
  return (
    <Screen onRefresh={standings.refetch}>
      <QueryView query={standings}>
        {(data) =>
          data.teams.length === 0 ? (
            <Empty title="No teams yet" message="The ladder shows once teams join the league." />
          ) : (
            <Ladder data={data} />
          )
        }
      </QueryView>
    </Screen>
  );
}

/** Room for percentages and games back beside the columns every phone gets. */
const WIDE = 600;

function Ladder({ data }: { data: StandingsAnswer }) {
  const wide = useWindowDimensions().width >= WIDE;
  const eachCategory = data.scoringMode === 'H2H_EACH_CATEGORY';
  const finals = data.finalsMatchups ?? [];
  const spots = data.openSpots ?? [];
  return (
    <>
      <View>
        <Text tone="secondary" style={styles.status}>
          {ladderStatus(data)}.
        </Text>
        <View style={styles.table}>
          <View
            style={[styles.row, styles.head]}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Text variant="label" tone="secondary" style={styles.rank}>
              #
            </Text>
            <Text variant="label" tone="secondary" style={styles.team}>
              Team
            </Text>
            <Cell head text="W" />
            <Cell head text="L" />
            <Cell head text="D" />
            {eachCategory ? null : <Cell head text="Cats" wide />}
            {wide ? (
              <>
                <Cell head text="Win %" wide />
                <Cell head text="Back" wide />
              </>
            ) : null}
          </View>
          {data.teams.map((team) => (
            <Fragment key={team.memberId}>
              <TeamRow
                team={team}
                isYours={team.memberId === data.viewerMemberId}
                eachCategory={eachCategory}
                wide={wide}
              />
              {team.rank === data.finalsTeams && team.rank < data.teams.length + spots.length ? (
                <FinalsLine teams={data.finalsTeams} />
              ) : null}
            </Fragment>
          ))}
          {spots.map(({ teamName }, index) => {
            const rank = data.teams.length + index + 1;
            return (
              <Fragment key={rank}>
                <View style={[styles.row, styles.rule]} accessible>
                  <Text
                    variant="strong"
                    tone="secondary"
                    maxFontSizeMultiplier={maxDenseFontScale}
                    style={styles.rank}
                  >
                    {rank}
                  </Text>
                  <View style={styles.team}>
                    <Text tone="secondary" style={styles.nameText}>
                      {teamName ?? 'Open spot'}
                    </Text>
                    {teamName ? (
                      <Text variant="caption" tone="secondary">
                        Not claimed yet
                      </Text>
                    ) : null}
                  </View>
                  <Cell quiet text="0" />
                  <Cell quiet text="0" />
                  <Cell quiet text="0" />
                  {eachCategory ? null : <Cell quiet text="0–0" wide />}
                  {wide ? (
                    <>
                      <Cell quiet text="0.0%" wide />
                      <Cell quiet text="–" wide />
                    </>
                  ) : null}
                </View>
                {rank === data.finalsTeams && index < spots.length - 1 ? (
                  <FinalsLine teams={data.finalsTeams} />
                ) : null}
              </Fragment>
            );
          })}
        </View>
        <Text variant="caption" tone="secondary" style={styles.note}>
          {eachCategory
            ? 'Every category won, lost or drawn counts on the ladder.'
            : 'Each matchup counts as one win, loss or draw. Cats is categories won and lost this season.'}
          {wide ? ' Back is how many wins a team is behind first, with a draw as half.' : ''}
          {data.teams.some((team) => team.finals)
            ? ' Finals chances come from simulating the rounds still to play.'
            : ''}
        </Text>
      </View>

      {finals.length ? (
        <Section title="Finals">
          {finals.map((matchup) => {
            const line = finalsLine(matchup);
            return (
              <Row
                key={matchup.id}
                title={line.title}
                subtitle={`${finalsTitle(matchup)}. Round ${matchup.round}`}
                value={line.score ?? undefined}
              />
            );
          })}
        </Section>
      ) : null}
    </>
  );
}

function FinalsLine({ teams }: { teams: number }) {
  return (
    <View style={styles.finalsLine}>
      <Text variant="label" tone="link">
        Top {teams} make finals
      </Text>
    </View>
  );
}

interface TeamRowProps {
  team: LadderTeam;
  isYours: boolean;
  /** Wins and losses already count categories, so the categories column would repeat them. */
  eachCategory: boolean;
  wide: boolean;
}

function TeamRow({ team, isYours, eachCategory, wide }: TeamRowProps) {
  const router = useRouter();
  const form = [streakWords(team.streak), finalsWords(team.finals)].filter(Boolean).join('. ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spokenTeam(team, isYours, eachCategory)}
      accessibilityHint="Opens their squad"
      onPress={() =>
        router.push({ pathname: '/teams/[memberId]', params: { memberId: team.memberId } })
      }
      android_ripple={{ color: 'rgba(0,0,0,0.08)' }}
      style={({ pressed }) => [
        styles.row,
        styles.rule,
        isYours && { backgroundColor: colors.sun },
        pressed && Platform.OS === 'ios' && { opacity: 0.6 },
      ]}
    >
      <Text variant="strong" maxFontSizeMultiplier={maxDenseFontScale} style={styles.rank}>
        {team.rank}
      </Text>
      <View style={styles.team}>
        <View style={styles.name}>
          <Text variant="strong" style={styles.nameText}>
            {team.teamName}
          </Text>
          {isYours ? <Badge label="You" tone="solid" /> : null}
        </View>
        {form ? (
          <Text variant="caption" style={isYours ? undefined : { color: colors.secondary }}>
            {form}
          </Text>
        ) : null}
      </View>
      <Cell text={String(team.wins)} />
      <Cell text={String(team.losses)} />
      <Cell text={String(team.draws)} />
      {eachCategory ? null : <Cell text={`${team.categoryWins}–${team.categoryLosses}`} wide />}
      {wide ? (
        <>
          <Cell text={team.winPct === null ? '–' : `${(team.winPct * 100).toFixed(1)}%`} wide />
          <Cell text={team.gamesBack > 0 ? String(team.gamesBack) : '–'} wide />
        </>
      ) : null}
    </Pressable>
  );
}

function Cell({
  text,
  head = false,
  quiet = false,
  wide = false,
}: {
  text: string;
  head?: boolean;
  /** For a place no team holds. */
  quiet?: boolean;
  wide?: boolean;
}) {
  const scale = Math.min(useWindowDimensions().fontScale, maxDenseFontScale);
  return (
    <Text
      variant={head ? 'label' : 'body'}
      tone={head || quiet ? 'secondary' : 'default'}
      maxFontSizeMultiplier={maxDenseFontScale}
      style={[styles.number, head ? null : styles.figure, { minWidth: (wide ? 67 : 28) * scale }]}
    >
      {text}
    </Text>
  );
}

const styles = StyleSheet.create({
  status: { paddingHorizontal: space.lg, paddingBottom: space.sm },
  table: {
    backgroundColor: colors.white,
    overflow: 'hidden',
    ...Platform.select({ ios: { marginHorizontal: space.lg, borderRadius: 12 }, default: {} }),
  },
  row: {
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
  head: { minHeight: 32 },
  rank: { minWidth: 22 },
  team: { flex: 1, gap: 2 },
  name: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.xs },
  nameText: { flexShrink: 1, fontSize: 15, lineHeight: 20 },
  number: { textAlign: 'right', fontVariant: ['tabular-nums'] },
  figure: { fontSize: 15, lineHeight: 20 },
  finalsLine: {
    borderTopWidth: 2,
    borderTopColor: colors.cobalt,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  note: { paddingHorizontal: space.lg, paddingTop: space.sm },
});
