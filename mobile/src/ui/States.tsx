import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ApiError } from '~/api/client';
import { colors, space } from '~/theme';

import { Button } from './Button';
import { Notice } from './Notice';
import { Text } from './Text';

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <View style={styles.centre} accessibilityLabel={label} accessibilityRole="progressbar">
      <ActivityIndicator size="large" color={colors.cobalt} />
    </View>
  );
}

interface EmptyProps {
  title: string;
  message?: string;
  action?: { title: string; onPress: () => void };
}

export function Empty({ title, message, action }: EmptyProps) {
  return (
    <View style={styles.centre}>
      <Text variant="heading" style={styles.words}>
        {title}
      </Text>
      {message ? (
        <Text tone="secondary" style={styles.words}>
          {message}
        </Text>
      ) : null}
      {action ? <Button title={action.title} onPress={action.onPress} /> : null}
    </View>
  );
}

export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Something went wrong. Try again.';
}

interface QueryViewProps<T> {
  query: UseQueryResult<T>;
  children: (data: T) => ReactNode;
}

/**
 * The states every loaded page has. What was already loaded stays on screen when a refresh fails,
 * under a notice that says it may be out of date.
 */
export function QueryView<T>({ query, children }: QueryViewProps<T>) {
  if (query.data !== undefined) {
    return (
      <>
        {query.isError ? (
          <Notice tone="outage" message={`Not up to date. ${errorMessage(query.error)}`} />
        ) : null}
        {children(query.data)}
      </>
    );
  }
  if (query.isError) {
    return (
      <Empty
        title="Could not load this"
        message={errorMessage(query.error)}
        action={{ title: 'Try again', onPress: () => void query.refetch() }}
      />
    );
  }
  return <Loading />;
}

const styles = StyleSheet.create({
  centre: {
    flex: 1,
    minHeight: 240,
    padding: space.xl,
    gap: space.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  words: { textAlign: 'center' },
});
