import type { ErrorBoundaryProps } from 'expo-router';
import { useEffect } from 'react';

import { reportError } from '~/lib/crashReports';

import { Screen } from './Screen';
import { Empty } from './States';

/** A page that threw. The rest of the app keeps working and this one can be tried again. */
export function RouteError({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => reportError(error), [error]);
  return (
    <Screen>
      <Empty
        title="This page stopped working"
        message="Nothing you saved is lost."
        action={{ title: 'Try again', onPress: () => void retry() }}
      />
    </Screen>
  );
}
