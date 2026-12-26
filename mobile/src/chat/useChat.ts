import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { chatKeys, getConversations, getMessages, getSummary } from './chatApi';

/** Whether the coach may post, their unread counts, and who else is in the league. */
export const useChatSummary = (leagueId: string) =>
  useQuery({
    queryKey: chatKeys.summary(leagueId),
    queryFn: ({ signal }) => getSummary(leagueId, signal),
  });

export const useConversations = (leagueId: string) =>
  useQuery({
    queryKey: chatKeys.conversations(leagueId),
    queryFn: ({ signal }) => getConversations(leagueId, signal),
  });

export const useMessages = (leagueId: string, conversationId: string | null) =>
  useInfiniteQuery({
    queryKey: chatKeys.messages(leagueId, conversationId ?? ''),
    queryFn: ({ pageParam, signal }) => getMessages(leagueId, conversationId!, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    enabled: conversationId !== null,
  });
