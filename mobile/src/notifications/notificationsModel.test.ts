import { noticeHref } from './notificationsModel';

it.each([
  [
    '/leagues/l1/social?view=board&post=p%201',
    { pathname: '/chat/posts/[postId]', params: { postId: 'p 1' } },
  ],
  [
    '/leagues/l1/social?view=chat',
    { pathname: '/chat/[conversationId]', params: { conversationId: 'league' } },
  ],
  [
    '/leagues/l1?tab=trades&tradeView=inbox&tradeId=t1',
    { pathname: '/trades/[tradeId]', params: { tradeId: 't1' } },
  ],
  ['/leagues/l1?tab=waivers', '/waivers'],
  ['/leagues/l1', '/home'],
])('opens %s in the app', (href, place) => {
  expect(noticeHref({ href })).toEqual(place);
});
