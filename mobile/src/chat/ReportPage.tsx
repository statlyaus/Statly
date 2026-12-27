import { useMutation } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { SocialReportContentType, SocialReportReason } from '@/types/social';

import { LeagueGate } from '~/league/LeagueGate';
import { space } from '~/theme';
import { Button, confirmHaptic } from '~/ui/Button';
import { Field } from '~/ui/Field';
import { Row, Section } from '~/ui/List';
import { Notice } from '~/ui/Notice';
import { Screen } from '~/ui/Screen';
import { errorMessage } from '~/ui/States';
import { Text } from '~/ui/Text';

import { reportContent } from './chatApi';
import { REPORT_REASONS } from './chatModel';
import { useBlockCoach } from './useBlockCoach';

type ReportParams = {
  contentType: SocialReportContentType;
  contentId: string;
  teamName: string;
  memberId?: string;
};

export default function ReportPage() {
  return <LeagueGate>{(league) => <Report leagueId={league.leagueId} />}</LeagueGate>;
}

function Report({ leagueId }: { leagueId: string }) {
  const router = useRouter();
  const { contentType, contentId, teamName, memberId } = useLocalSearchParams<ReportParams>();
  const [reason, setReason] = useState<SocialReportReason | null>(null);
  const [details, setDetails] = useState('');
  const { block, busy, error } = useBlockCoach(leagueId);
  const isCoach = contentType === 'member';
  const report = useMutation({
    mutationFn: (chosen: SocialReportReason) =>
      reportContent(leagueId, {
        contentType,
        contentId,
        reason: chosen,
        details: details.trim() || undefined,
      }),
    onSuccess: confirmHaptic,
  });

  if (report.isSuccess) {
    return (
      <Screen>
        <View style={styles.box} accessibilityLiveRegion="polite">
          <Text variant="heading">Report sent</Text>
          <Text>
            {`Statly looks at every report within 24 hours. We remove what breaks the chat rules and close the accounts of coaches who post it. ${teamName} is not told who reported them.`}
          </Text>
          <Text>If someone is in danger, call 000.</Text>
          {error ? <Text tone="danger">{`Not blocked. ${errorMessage(error)}`}</Text> : null}
          {memberId ? (
            <Button
              title={`Block ${teamName}`}
              variant="outline"
              busy={busy}
              onPress={() =>
                void block({ memberId, teamName }).then((blocked) => blocked && router.back())
              }
            />
          ) : null}
          <Button title="Close" onPress={() => router.back()} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      {report.isError ? (
        <Notice tone="error" message={`Report not sent. ${errorMessage(report.error)}`} />
      ) : null}
      <Section
        title={
          isCoach ? `Why are you reporting ${teamName}?` : `What is wrong with this ${contentType}?`
        }
        footer={
          isCoach
            ? 'They are not told who reported them.'
            : `Written by ${teamName}. They are not told who reported them.`
        }
      >
        {REPORT_REASONS.map((item) => (
          <Row
            key={item.reason}
            title={item.label}
            selected={reason === item.reason}
            onPress={() => setReason(item.reason)}
          />
        ))}
      </Section>
      <View style={styles.box}>
        <Field
          label="Details"
          hint="Optional. Anything that helps us understand it."
          value={details}
          onChangeText={setDetails}
          maxLength={2000}
          multiline
          style={styles.details}
        />
        <Button
          title="Send report"
          busy={report.isPending}
          disabled={reason === null}
          onPress={() => reason && report.mutate(reason)}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  box: { paddingHorizontal: space.lg, gap: space.lg },
  details: { minHeight: 96, textAlignVertical: 'top' },
});
