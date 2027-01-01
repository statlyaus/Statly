'use client';

import { useSyncExternalStore, type ComponentType } from 'react';

const noChanges = () => () => {};

/**
 * A panel whose controls stay disabled until its code runs. The server sends the panel's HTML ahead of
 * that code, and a tap on a button that is not listening yet would be lost without a word.
 */
export function usableOnceLoaded<Props extends object>(Panel: ComponentType<Props>) {
  return function UsableOnceLoaded(props: Props) {
    const loaded = useSyncExternalStore(
      noChanges,
      () => true,
      () => false
    );
    return (
      <fieldset role="presentation" disabled={!loaded} className="contents">
        <Panel {...props} />
      </fieldset>
    );
  };
}
