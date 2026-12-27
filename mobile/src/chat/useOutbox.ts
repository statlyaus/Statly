import { useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';

import type { SocialMessage } from '@/types/social';

import { errorMessage } from '~/ui/States';

import { chatKeys } from './chatApi';
import { withMessage } from './chatModel';
import type { ChatMessagePage } from './chatTypes';

/** A message the server has not confirmed. `error` is null while it is on its way. */
export interface Unsent {
  key: string;
  content: string;
  error: string | null;
}

interface Outbox {
  unsent: Unsent[];
  send: (content: string) => void;
  retry: (message: Unsent) => void;
  discard: (key: string) => void;
}

/**
 * Messages being sent and those that failed, kept while the app runs so leaving the page loses
 * nothing. A retry carries the first attempt's key, so a message that did arrive is not sent twice.
 */
export function useOutbox(
  leagueId: string,
  /** The conversation, or the coach when there is none yet. */
  target: string,
  post: (
    content: string,
    key: string
  ) => Promise<{ conversationId: string; message: SocialMessage }>
): Outbox {
  const queryClient = useQueryClient();
  const queryKey = ['chat-outbox', leagueId, target];
  const { data: unsent } = useQuery({
    queryKey,
    queryFn: (): Unsent[] => [],
    initialData: [],
    enabled: false,
    staleTime: Infinity,
    gcTime: Infinity,
  });
  const change = (update: (current: Unsent[]) => Unsent[]) =>
    queryClient.setQueryData<Unsent[]>(queryKey, (current) => update(current ?? []));
  const discard = (key: string) => change((all) => all.filter((entry) => entry.key !== key));

  async function attempt(content: string, key: string) {
    change((all) => [...all.filter((entry) => entry.key !== key), { key, content, error: null }]);
    try {
      const { conversationId, message } = await post(content, key);
      queryClient.setQueryData<InfiniteData<ChatMessagePage>>(
        chatKeys.messages(leagueId, conversationId),
        (data) => withMessage(data, message)
      );
      discard(key);
      void queryClient.invalidateQueries({ queryKey: chatKeys.conversations(leagueId) });
    } catch (error) {
      change((all) =>
        all.map((entry) => (entry.key === key ? { ...entry, error: errorMessage(error) } : entry))
      );
      // A refusal can mean a mute or new rules since the page loaded.
      void queryClient.invalidateQueries({ queryKey: chatKeys.summary(leagueId) });
    }
  }

  return {
    unsent,
    send: (content) => void attempt(content, randomUUID()),
    retry: ({ content, key }) => void attempt(content, key),
    discard,
  };
}
