import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { formatLeagueTime } from '@/lib/leagueTime';
import { FANTASY_CATEGORIES, REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';
import { LEAGUE_CONSTRAINTS } from '@/types/leagues';

import { saveTeamName } from '~/account/accountApi';
import { ApiError } from '~/api/client';
import { links } from '~/config';
import { colors, space, touchTarget } from '~/theme';
import { Button, confirmHaptic } from '~/ui/Button';
import { Field } from '~/ui/Field';
import { Row, Section } from '~/ui/List';
import { Notice } from '~/ui/Notice';
import { Screen } from '~/ui/Screen';
import { errorMessage } from '~/ui/States';
import { Text } from '~/ui/Text';

import { createLeague } from './leagueApi';
import {
  createLeagueRequest,
  deviceTimeZone,
  draftStart,
  leagueNameError,
  TEAM_COUNTS,
  teamNameError,
  zoneCity,
  type DraftChoice,
} from './newLeagueModel';
import { useOpenLeague } from './useOpenLeague';

const DRAFT_CHOICES: readonly { value: DraftChoice; title: string }[] = [
  { value: 'later', title: 'Decide later' },
  { value: 'tomorrow', title: 'Tomorrow' },
  { value: 'saturday', title: 'Next Saturday' },
];

const CATEGORY_NAMES = REAL_DATA_NINE_CATEGORY_PRESET.map((key) =>
  FANTASY_CATEGORIES[key].label.toLowerCase()
);

/** The short form. Everything else starts on the website's defaults and can be changed there. */
export default function NewLeaguePage() {
  const openLeague = useOpenLeague();
  const [now] = useState(() => new Date());
  const [timeZone] = useState(deviceTimeZone);
  const [name, setName] = useState('');
  const [teams, setTeams] = useState<number>(12);
  const [teamName, setTeamName] = useState('');
  const [draft, setDraft] = useState<DraftChoice>('later');
  const [tried, setTried] = useState(false);
  /** Set once the league exists, so a team name that fails to save never makes a second league. */
  const [madeId, setMadeId] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: async () => {
      const id =
        madeId ??
        (await createLeague(createLeagueRequest({ name, teams, draft, timeZone }, now))).id;
      setMadeId(id);
      if (teamName.trim()) await saveTeamName(id, teamName.trim());
      return id;
    },
    onSuccess: async (id) => {
      confirmHaptic();
      await openLeague(id);
    },
  });

  const nameError = leagueNameError(name);
  const teamError = teamNameError(teamName);
  const submit = () => {
    setTried(true);
    if (!nameError && !teamError) create.mutate();
  };

  if (madeId && create.isError) {
    return (
      <Screen>
        <Notice
          tone="error"
          message={`${name.trim()} is made, but your team name was not saved. ${errorMessage(create.error)}`}
        />
        <View style={styles.form}>
          <TeamNameField value={teamName} onChange={setTeamName} error={teamError} />
          <Button
            title="Save team name"
            busy={create.isPending}
            disabled={teamError !== null}
            onPress={submit}
          />
          <Button
            title="Open your league"
            variant="outline"
            onPress={() => void openLeague(madeId)}
          />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.form}>
        <Field
          label="League name"
          testID="league-name"
          value={name}
          onChangeText={setName}
          maxLength={LEAGUE_CONSTRAINTS.name.maxLength}
          autoCapitalize="words"
          autoComplete="off"
          error={tried ? nameError : null}
        />
        <TeamNameField value={teamName} onChange={setTeamName} error={teamError} />
      </View>

      <Section footer="You can start with fewer. An odd number means a bye each round.">
        <TeamCount value={teams} onChange={setTeams} />
      </Section>

      <Section
        title="Draft"
        footer={`Times are ${zoneCity(timeZone)} time, for the draft and for lineup locks. You can pick any other draft time on the website.`}
      >
        {DRAFT_CHOICES.map(({ value, title }) => {
          const start = draftStart(value, now);
          return (
            <Row
              key={value}
              title={title}
              subtitle={start ? formatLeagueTime(start, timeZone) : undefined}
              selected={draft === value}
              onPress={() => setDraft(value)}
            />
          );
        })}
      </Section>

      <Section
        title="How it starts"
        footer={`Private, with a snake draft in random order. Coaches play head to head on ${CATEGORY_NAMES.slice(0, -1).join(', ')} and ${CATEGORY_NAMES.at(-1)}.`}
      >
        <Row
          title="Choose every setting on the website"
          tone="link"
          onPress={() => void WebBrowser.openBrowserAsync(links.createLeague)}
        />
      </Section>

      {create.isError ? <Notice tone="error" message={createProblem(create.error)} /> : null}
      <View style={styles.form}>
        <Button
          title="Create league"
          testID="create-league"
          busy={create.isPending || create.isSuccess}
          onPress={submit}
        />
      </View>
    </Screen>
  );
}

/** A lost answer may have come after the league was saved, and a second try would make a second one. */
function createProblem(error: unknown): string {
  return error instanceof ApiError && error.status >= 400 && error.status < 500
    ? `League not made. ${error.message}`
    : 'We could not confirm that your league was made. Look for it in your leagues before you try again.';
}

function TeamNameField({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  error: string | null;
}) {
  return (
    <Field
      label="Your team name"
      testID="team-name"
      hint="Leave it empty and pick one later."
      value={value}
      onChangeText={onChange}
      maxLength={LEAGUE_CONSTRAINTS.teamName.maxLength}
      autoCapitalize="words"
      autoComplete="off"
      error={error}
    />
  );
}

function TeamCount({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const index = TEAM_COUNTS.findIndex((count) => count === value);
  const step = (by: 1 | -1) => {
    const next = TEAM_COUNTS[index + by];
    if (next !== undefined) onChange(next);
  };
  return (
    <View style={styles.count}>
      <Text style={styles.countLabel}>Number of teams</Text>
      <StepButton
        icon="remove"
        label="Fewer teams"
        disabled={index === 0}
        onPress={() => step(-1)}
      />
      <Text
        variant="strong"
        style={styles.countValue}
        accessibilityLiveRegion="polite"
        accessibilityLabel={`${value} teams`}
      >
        {value}
      </Text>
      <StepButton
        icon="add"
        label="More teams"
        disabled={index === TEAM_COUNTS.length - 1}
        onPress={() => step(1)}
      />
    </View>
  );
}

function StepButton({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: 'add' | 'remove';
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      android_ripple={{ color: 'rgba(0,0,0,0.12)', borderless: true, radius: 22 }}
      style={({ pressed }) => [styles.step, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={24} color={disabled ? colors.input : colors.cobalt} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  form: { paddingHorizontal: space.lg, gap: space.lg },
  count: {
    minHeight: touchTarget + 8,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: space.lg,
    paddingRight: space.sm,
  },
  countLabel: { flex: 1 },
  countValue: { minWidth: 32, textAlign: 'center', fontVariant: ['tabular-nums'] },
  step: {
    width: touchTarget,
    height: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
});
