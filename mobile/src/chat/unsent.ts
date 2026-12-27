import { queryClient } from '~/api/queryClient';

/**
 * Words typed but not sent, kept while the app is open so leaving a chat does not lose them. They sit
 * in the query cache because signing out empties it.
 */
const key = (box: string) => ['unsent', box];
queryClient.setQueryDefaults(['unsent'], { gcTime: Infinity });

export const readUnsent = (box: string): string => queryClient.getQueryData<string>(key(box)) ?? '';

export function keepUnsent(box: string, text: string): void {
  if (text) queryClient.setQueryData(key(box), text);
  else queryClient.removeQueries({ queryKey: key(box), exact: true });
}
