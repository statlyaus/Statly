import { fireEvent, render, screen } from '@testing-library/react-native';

import { Composer } from './Composer';

const box = (unsentKey: string) => (
  <Composer label="Message league chat" maxLength={100} onSend={() => {}} unsentKey={unsentKey} />
);

it('keeps words that were not sent for when the coach comes back to that chat', async () => {
  const first = await render(box('a'));
  await fireEvent.changeText(screen.getByLabelText('Message league chat'), 'Half a thought');
  await first.unmount();

  const other = await render(box('b'));
  expect(screen.getByLabelText('Message league chat').props.value).toBe('');
  await other.unmount();

  const back = await render(box('a'));
  expect(screen.getByLabelText('Message league chat').props.value).toBe('Half a thought');
  await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
  await back.unmount();

  await render(box('a'));
  expect(screen.getByLabelText('Message league chat').props.value).toBe('');
});
